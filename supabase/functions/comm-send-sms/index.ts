import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";
import { isMySubaccount } from "../_shared/account-access.ts";
import { SMS_MANUAL_FOOTER, smsBody, usPhoneE164 } from "../_shared/automation-core.ts";
import { getCrmUser } from "../_shared/co-admin.ts";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

// Twilio: mismos secretos que run-automations; el toll-free de Acros Software LLC va por defecto.
const TWILIO_SID = Deno.env.get("TWILIO_ACCOUNT_SID") ?? "";
const TWILIO_TOKEN = Deno.env.get("TWILIO_AUTH_TOKEN") ?? "";
const TWILIO_FROM = Deno.env.get("TWILIO_FROM_NUMBER") ?? "+18334826013";

/**
 * POST /functions/v1/comm-send-sms     (verify_jwt = true)
 *
 * SMS escrito a mano desde Comunicaciones. Solo el superadmin. Sale por el toll-free de Acros Software LLC y queda
 * en crm_comm_messages, en el hilo de la persona.
 *
 * Ese número se verificó para avisos de citas, así que se aplican los mismos candados que en Automatizaciones:
 *   · solo números +1 (un toll-free de EE. UU. no entrega fuera);
 *   · nunca a quien respondió STOP;
 *   · solo si hay base para escribirle (comm_sms_basis): ya escribió, ya se le envió uno, aceptó al agendar o es
 *     dueño de una cuenta. No se le escribe «en frío» a cualquiera.
 * El pie «— Acros Software» identifica al remitente y el primer SMS a cada número lleva «Reply STOP to opt out.».
 *
 * Body: { phone, body, account_id?, contact_id? }
 *   phone: clave del hilo (teléfono con código de país) o cualquier formato de un número +1.
 *
 * Responde 200 { id } con la fila del historial.
 */
Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Método no permitido" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return respond({ error: "Unauthorized" }, 401);
  const { data: { user: caller }, error: authErr } = await getCrmUser(supabase, authHeader.replace("Bearer ", ""));
  if (authErr || !caller) return respond({ error: "Unauthorized" }, 401);

  const { data: adminId } = await supabase.rpc("get_admin_user_id");
  if (!adminId || caller.id !== adminId) return respond({ error: "No autorizado" }, 403);

  if (!TWILIO_SID || !TWILIO_TOKEN) return respond({ error: "Twilio no está configurado" }, 500);

  try {
    const input = await req.json().catch(() => ({}));
    const text = String(input?.body ?? "").trim().slice(0, 1000);
    const accountId = typeof input?.account_id === "string" && input.account_id ? input.account_id : adminId;
    const contactId = typeof input?.contact_id === "string" && input.contact_id ? input.contact_id : null;

    const to = usPhoneE164(String(input?.phone ?? ""));
    if (!to) return respond({ error: "El número no es de EE. UU. o Canadá (+1): el número toll-free solo entrega ahí" }, 400);
    if (!text) return respond({ error: "El mensaje está vacío" }, 400);
    if (accountId !== adminId && !(await isMySubaccount(supabase, caller.id, accountId))) {
      return respond({ error: "Cuenta no encontrada" }, 404);
    }
    if (contactId) {
      const { data: c } = await supabase.from("crm_contacts").select("user_id").eq("id", contactId).maybeSingle();
      if (!c || c.user_id !== accountId) return respond({ error: "Contacto no encontrado" }, 404);
    }

    const phoneKey = to.slice(1); // +1XXXXXXXXXX → 1XXXXXXXXXX, igual que comm_phone_key

    const { data: rec } = await supabase.from("crm_sms_recipients")
      .select("first_sent_at, opted_out_at").eq("phone", to).maybeSingle();
    if (rec?.opted_out_at) return respond({ error: "Esta persona respondió STOP: ya no recibe SMS" }, 409);

    const { data: basis } = await supabase.rpc("comm_sms_basis", { p_key: phoneKey });
    if (!basis) {
      return respond({
        error: "No hay base para escribirle un SMS: no ha aceptado recibirlos al agendar, no te ha escrito ni se le ha enviado uno antes",
      }, 403);
    }

    const finalBody = smsBody(text, !rec?.first_sent_at, SMS_MANUAL_FOOTER);
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_SID}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${TWILIO_SID}:${TWILIO_TOKEN}`)}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: to, From: TWILIO_FROM, Body: finalBody }),
    });
    const out = await res.json().catch(() => ({}));
    const now = new Date().toISOString();

    let error: string | null = null;
    if (!res.ok) {
      // 21610 = la persona respondió STOP: Twilio ya no le entrega nada. Queda registrado como baja.
      if (out?.code === 21610) {
        await supabase.from("crm_sms_recipients").upsert(
          { phone: to, opted_out_at: now, opt_out_source: "twilio_21610", updated_at: now },
          { onConflict: "phone" },
        );
        error = "Esta persona respondió STOP: ya no recibe SMS";
      } else {
        error = `Twilio ${res.status}${out?.code ? ` (${out.code})` : ""}: ${String(out?.message ?? "").slice(0, 160)}`;
      }
    } else {
      await supabase.from("crm_sms_recipients").upsert(
        { phone: to, first_sent_at: rec?.first_sent_at ?? now, last_sent_at: now, updated_at: now },
        { onConflict: "phone" },
      );
    }

    const { data: row, error: logError } = await supabase.from("crm_comm_messages").insert({
      channel: "sms", direction: "out", source: "manual", account_id: accountId, contact_id: contactId,
      phone: phoneKey, body: finalBody, status: error ? "failed" : "sent", error, provider_id: out?.sid ?? null,
    }).select("id").single();
    if (logError) console.error("[comm-send-sms] historial", logError.message);

    if (error) return respond({ error }, 502);
    return respond({ id: row?.id ?? null });
  } catch (e) {
    console.error("[comm-send-sms]", e);
    return respond({ error: "No se pudo enviar el SMS" }, 500);
  }
});
