// Recibe el formulario público /tarjeta: quien ya llenó el onboarding deja la tarjeta que quiere usar como método de pago de sus anuncios
// (Facebook / Google). Solo se piden los datos de la tarjeta: de quién es se sabe por el contacto del onboarding.
//   · Normal: el onboarding lleva a /tarjeta?s=<id del envío>; esa id dice a qué contacto pertenece (crm_form_submissions.contact_id).
//   · Sin esa id (link suelto o vencido): se pide el WhatsApp y se busca el contacto por teléfono. Respuesta 400 con code "needs_phone".
// La tarjeta se cifra aquí (AES-256-GCM, llave CARD_VAULT_KEY) y se guarda en crm_card_submissions de la cuenta del superadmin, ligada al contacto
// (contact_id) y con su etiqueta «tarjeta-recibida». Después se avisa por push al superadmin (solo cliente, marca y últimos 4).
// verify_jwt = false (visitante anónimo): se protege con límite por IP (check_rate_limit), validación estricta y una trampa para bots.
// Nunca se registra el cuerpo de la petición ni nada de la tarjeta.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { PUBLIC_CORS_HEADERS } from "../_shared/cors.ts";
import { encryptCard, importVaultKey, parseCardRequest } from "../_shared/card-vault.ts";
import { sendPushToUsers } from "../_shared/push.ts";

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const ONBOARDING_SLUG = "onboarding-acros";
/** Cuánto tiempo después del onboarding sigue valiendo su link de tarjeta. */
const ONBOARDING_LINK_DAYS = 30;
const CARD_TAG = "tarjeta-recibida";
const BRAND_LABEL: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", amex: "American Express", discover: "Discover", other: "Tarjeta" };

function respond(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...PUBLIC_CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/** Contacto del onboarding al que pertenece el envío (solo si es un envío reciente del formulario de onboarding del superadmin). */
async function contactFromSubmission(submissionId: string, adminId: string): Promise<string | null> {
  const { data: sub } = await supabase.from("crm_form_submissions")
    .select("contact_id, created_at, form_id").eq("id", submissionId).maybeSingle();
  if (!sub?.contact_id) return null;
  if (Date.now() - new Date(sub.created_at).getTime() > ONBOARDING_LINK_DAYS * 86_400_000) return null;
  const { data: form } = await supabase.from("crm_forms").select("slug, user_id").eq("id", sub.form_id).maybeSingle();
  if (!form || form.slug !== ONBOARDING_SLUG || form.user_id !== adminId) return null;
  return sub.contact_id as string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: PUBLIC_CORS_HEADERS });
  if (req.method !== "POST") return respond({ error: "Método no permitido" }, 405);

  let body: any;
  try { body = await req.json(); } catch { return respond({ error: "JSON inválido" }, 400); }

  // Trampa para bots: el campo «hp» está oculto para las personas. Si trae algo, se responde como éxito sin guardar nada.
  if (typeof body?.hp === "string" && body.hp.trim() !== "") return respond({ ok: true });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? req.headers.get("x-real-ip") ?? "unknown";
  const { data: allowed, error: rlErr } = await supabase.rpc("check_rate_limit", { p_key: `card-submit:${ip}`, p_window_seconds: 3600, p_max_count: 8 });
  if (rlErr) console.error("rate_limit check error (non-blocking):", rlErr.message);
  if (allowed === false) return respond({ error: "Demasiados intentos. Intenta más tarde." }, 429);

  try {
    const parsed = parseCardRequest(body);
    if (!parsed.ok) return respond({ error: parsed.error }, 400);
    const v = parsed.value;

    const { data: adminId } = await supabase.rpc("get_admin_user_id");
    if (!adminId) return respond({ error: "Formulario no disponible" }, 503);

    // ¿De quién es la tarjeta? Primero por el envío del onboarding; si no, por el WhatsApp que escribió.
    let contactId: string | null = null;
    if (v.submissionId) contactId = await contactFromSubmission(v.submissionId, adminId as string);
    if (!contactId && v.contactPhone) {
      const { data: byPhone } = await supabase.rpc("find_contact_by_phone", { p_user_id: adminId, p_phone: v.contactPhone });
      contactId = (byPhone as string | null) ?? null;
    }
    if (!contactId && !v.contactPhone) {
      return respond({ error: "Escribe tu número de WhatsApp para saber de quién es la tarjeta.", code: "needs_phone" }, 400);
    }

    const { data: contact } = contactId
      ? await supabase.from("crm_contacts").select("id, name, company, phone, tags").eq("id", contactId).maybeSingle()
      : { data: null };

    const key = await importVaultKey(Deno.env.get("CARD_VAULT_KEY"));
    const id = crypto.randomUUID();
    const vault = await encryptCard(key, id, v.secret);

    const clientName = contact?.name?.trim() || "Sin contacto";
    const { error } = await supabase.from("crm_card_submissions").insert({
      id, user_id: adminId as string, contact_id: contact?.id ?? null, client_name: clientName, business: contact?.company ?? "",
      contact: contact?.phone ?? v.contactPhone, brand: v.brand, last4: v.last4, vault,
    });
    if (error) { console.error("insert card:", error.code); return respond({ error: "No pudimos guardar tus datos. Intenta de nuevo." }, 500); }

    // Etiqueta en el contacto para verla de un vistazo en Contactos. Un fallo aquí no afecta al envío.
    if (contact) {
      try {
        const tags = Array.from(new Set([...((contact.tags ?? []) as string[]), CARD_TAG]));
        await supabase.from("crm_contacts").update({ tags }).eq("id", contact.id);
      } catch (e) {
        console.error("etiqueta (no crítico):", e instanceof Error ? e.message : "error");
      }
    }

    // Aviso al superadmin: sin datos de la tarjeta (solo marca y últimos 4). Un fallo del push no afecta al envío.
    try {
      await sendPushToUsers(supabase, [adminId as string], {
        title: "💳 Tarjeta recibida",
        body: `${clientName}\n${BRAND_LABEL[v.brand]} •••• ${v.last4}`,
        url: "/crm",
      });
    } catch (e) {
      console.error("push (no crítico):", e instanceof Error ? e.message : "error");
    }

    return respond({ ok: true });
  } catch (e) {
    // Solo el mensaje del error: nunca el cuerpo de la petición.
    console.error("card-submit:", e instanceof Error ? e.message : "error");
    return respond({ error: "Error inesperado" }, 500);
  }
});
