/**
 * twilio-sms-webhook
 * Twilio llama aquí cuando alguien responde un SMS al número toll-free.
 *   - Todo SMS recibido queda en crm_comm_messages: se ve en el hilo de la persona en Comunicaciones.
 *   - STOP (y sus sinónimos) marca el número como dado de baja en crm_sms_recipients; START lo vuelve a habilitar.
 *   - Cualquier otro mensaje emite el evento «sms_received» para las Automatizaciones: la automatización de partida
 *     «SMS nuevo en Comunicaciones» lo convierte en push al superadmin (se puede pausar o editar desde ahí).
 * Twilio ya contesta por su cuenta a STOP/START/HELP, así que respondemos un TwiML vacío.
 *
 * Seguridad: se exige la firma X-Twilio-Signature (HMAC-SHA1 con el Auth Token sobre la URL + parámetros),
 * así nadie más puede dar de baja o de alta números.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { displayPhone } from "../_shared/automation-core.ts";
import { emitAutomationEvent } from "../_shared/automation-events.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const supabase = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const TWILIO_TOKEN = Deno.env.get("TWILIO_AUTH_TOKEN") ?? "";
// La URL exacta que configura Twilio: la firma se calcula sobre ella.
const PUBLIC_URL = `${SUPABASE_URL}/functions/v1/twilio-sms-webhook`;

const OPT_OUT = new Set(["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT", "REVOKE", "OPTOUT"]);
const OPT_IN = new Set(["START", "YES", "UNSTOP"]);

const twiml = (status = 200) =>
  new Response("<?xml version=\"1.0\" encoding=\"UTF-8\"?><Response></Response>", {
    status, headers: { "Content-Type": "text/xml" },
  });

async function validSignature(signature: string, params: URLSearchParams): Promise<boolean> {
  if (!TWILIO_TOKEN || !signature) return false;
  const keys = [...new Set(params.keys())].sort();
  const data = PUBLIC_URL + keys.map((k) => k + params.getAll(k).join("")).join("");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(TWILIO_TOKEN), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));
  const expected = btoa(String.fromCharCode(...mac));
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

function usPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

/**
 * SMS recibido → evento para las Automatizaciones, a nombre de la cuenta principal (el número es de Acros Software).
 * Nunca lanza: un fallo aquí no puede hacer que Twilio reintente ni perder el SMS, que ya quedó guardado.
 */
async function notifySmsReceived(phone: string, text: string): Promise<void> {
  try {
    const { data: adminId } = await supabase.rpc("get_admin_user_id");
    if (!adminId) return;
    // Quién es: ficha de contacto (de cualquiera de sus cuentas) o dueño de subcuenta; si no, solo el teléfono.
    const { data } = await supabase.rpc("comm_sms_sender", { p_key: phone.slice(1) });
    const who = (Array.isArray(data) ? data[0] : data) as { contact_id?: string | null; name?: string | null } | null;
    const label = displayPhone(phone);
    await emitAutomationEvent(supabase, {
      user_id: adminId,
      type: "sms_received",
      contact_id: who?.contact_id ?? null,
      payload: {
        mensaje_texto: text.slice(0, 300),
        remitente: who?.name ? `${who.name} (${label})` : label,
        contact_phone: phone,
        contact_name: who?.name ?? null,
      },
    });
  } catch (e) {
    console.error("[twilio-sms-webhook] aviso", e instanceof Error ? e.message : e);
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  const params = new URLSearchParams(await req.text());
  if (!(await validSignature(req.headers.get("X-Twilio-Signature") ?? "", params))) {
    console.warn("[twilio-sms-webhook] firma inválida");
    return new Response("forbidden", { status: 403 });
  }

  const phone = usPhone(params.get("From") ?? "");
  if (!phone) return twiml();

  // Con «Advanced Opt-Out» Twilio manda OptOutType; si no, se mira la palabra recibida.
  const type = (params.get("OptOutType") ?? "").toUpperCase();
  const word = (params.get("Body") ?? "").trim().toUpperCase();
  const now = new Date().toISOString();

  const { error: logError } = await supabase.from("crm_comm_messages").insert({
    channel: "sms", direction: "in", status: "received", source: "inbound",
    phone: phone.slice(1), body: (params.get("Body") ?? "").slice(0, 2000), provider_id: params.get("MessageSid"),
  });
  if (logError) console.error("[twilio-sms-webhook] historial", logError.message);

  const isStop = type === "STOP" || (!type && OPT_OUT.has(word));
  const isStart = type === "START" || (!type && OPT_IN.has(word));
  // Las bajas y altas (STOP, START…) no avisan. Un «YES» sí: Twilio lo cuenta como alta, pero casi siempre es
  // alguien contestando a un recordatorio de cita.
  if (!isStop && (!isStart || word === "YES")) await notifySmsReceived(phone, params.get("Body") ?? "");

  if (isStop) {
    const { error } = await supabase.from("crm_sms_recipients").upsert(
      { phone, opted_out_at: now, opt_out_source: "stop", updated_at: now }, { onConflict: "phone" },
    );
    if (error) console.error("[twilio-sms-webhook] baja", error.message);
  } else if (isStart) {
    const { error } = await supabase.from("crm_sms_recipients").upsert(
      { phone, opted_out_at: null, opt_out_source: null, opted_in_at: now, updated_at: now }, { onConflict: "phone" },
    );
    if (error) console.error("[twilio-sms-webhook] alta", error.message);
  }
  return twiml();
});
