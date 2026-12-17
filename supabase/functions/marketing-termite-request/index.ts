// Recibe el formulario de la landing /marketing-termite (anuncios en Facebook y Google para negocios de termite tenting, 1 mes gratis). Es la copia de
// marketing-tree-request con su propio formulario, etiquetas y tabla de visitas: así estos contactos no se mezclan con los de tree service.
// Guarda el envío en el formulario del CRM «Marketing Termite Tenting» (slug marketing-termite, de la cuenta del superadmin), crea/actualiza el contacto con
// la etiqueta marketing-termite y emite el evento de formulario enviado (el push al superadmin lo manda la automatización de ese formulario). El mensaje de
// WhatsApp lo envía la propia persona desde la landing (wa.me con sus datos).
// Split test: { action: "visit", variant, visitor_id } cuenta una visita única (tabla marketing_termite_split_visits); el formulario acepta además `variant`
// y el contacto queda etiquetado marketing-termite-v-<variante> (la primera que vio).
// verify_jwt = false (visitante anónimo): se protege con límite por IP (check_rate_limit) y validando todo en marketing-tree.ts (el formulario es el mismo).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { PUBLIC_CORS_HEADERS } from "../_shared/cors.ts";
import { emitFormSubmitted } from "../_shared/automation-events.ts";
import {
  MARKETING_TERMITE_DEDUPE_DAYS, MARKETING_TERMITE_PIXEL_ID, MARKETING_TERMITE_SLUG, MARKETING_TERMITE_TAG, MT_FIELD, buildSubmissionData,
  marketingTermiteLeadCustomData, parseMarketingTermiteRequest, parseVariant, parseVisitorId, withVariantTag,
} from "../_shared/marketing-termite.ts";
import { buildUserData, parseTracking, sendCapiEvent } from "../_shared/meta-capi.ts";

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);


function respond(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...PUBLIC_CORS_HEADERS, "Content-Type": "application/json" } });
}

/** Formulario del CRM donde caen los pedidos (de la cuenta del superadmin). */
async function loadForm(): Promise<{ id: string; user_id: string } | null> {
  const { data: adminId } = await supabase.rpc("get_admin_user_id");
  if (!adminId) return null;
  const { data: form } = await supabase
    .from("crm_forms").select("id, user_id, name, fields").eq("user_id", adminId as string).eq("slug", MARKETING_TERMITE_SLUG).maybeSingle();
  return form ?? null;
}

/** Contacto ya existente de esa cuenta: primero por WhatsApp y, si no (formulario anterior), por correo. */
async function findContact(userId: string, email: string, phone: string) {
  for (const [col, value] of [["phone", phone], ["email", email]] as const) {
    if (!value) continue;
    const { data, error } = await supabase
      .from("crm_contacts").select("id, tags, custom_fields").eq("user_id", userId).eq(col, value).limit(1).maybeSingle();
    if (error) throw error;
    if (data) return data;
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: PUBLIC_CORS_HEADERS });
  if (req.method !== "POST") return respond({ error: "Método no permitido" }, 405);

  let body: any;
  try { body = await req.json(); } catch { return respond({ error: "JSON inválido" }, 400); }
  const isVisit = body?.action === "visit";

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? req.headers.get("x-real-ip") ?? "unknown";
  const { data: allowed, error: rlErr } = await supabase.rpc("check_rate_limit", {
    // Las visitas llevan su propio límite: nunca le quitan intentos al formulario.
    p_key: isVisit ? `marketing-termite-visit:${ip}` : `marketing-termite:${ip}`,
    p_window_seconds: 3600,
    p_max_count: isVisit ? 120 : 10,
  });
  if (rlErr) console.error("rate_limit check error (non-blocking):", rlErr);
  if (allowed === false) return respond({ error: "Demasiadas solicitudes. Intenta más tarde." }, 429);

  if (isVisit) {
    const variant = parseVariant(body);
    const visitorId = parseVisitorId(body);
    if (!variant || !visitorId) return respond({ error: "Visita inválida" }, 400);
    // Un visitante cuenta una sola vez (la primera versión que vio): si ya estaba, no se toca nada.
    const { error } = await supabase.from("marketing_termite_split_visits").upsert({ visitor_id: visitorId, variant }, { onConflict: "visitor_id", ignoreDuplicates: true });
    if (error) { console.error("visit:", error); return respond({ error: "No se pudo contar la visita" }, 500); }
    return respond({ ok: true });
  }

  try {
    const parsed = parseMarketingTermiteRequest(body);
    if (!parsed.ok) return respond({ error: parsed.error }, 400);
    const v = parsed.value;
    const variant = parseVariant(body);

    const form = await loadForm();
    if (!form) return respond({ error: "Formulario no disponible" }, 503);

    // Un mismo WhatsApp no duplica su pedido: si ya lo envió hace poco, se responde como éxito sin duplicar nada.
    const since = new Date(Date.now() - MARKETING_TERMITE_DEDUPE_DAYS * 86_400_000).toISOString();
    const { count: dup } = await supabase
      .from("crm_form_submissions").select("id", { count: "exact", head: true })
      .eq("form_id", form.id).gte("created_at", since)
      .filter(`data->>${MT_FIELD.whatsapp}`, "eq", v.whatsapp);
    if ((dup ?? 0) > 0) return respond({ ok: true, already: true });

    const data = buildSubmissionData(v);
    const { error: subErr } = await supabase.from("crm_form_submissions").insert({ form_id: form.id, data, terms_accepted: true, terms_accepted_at: new Date().toISOString() });
    if (subErr) { console.error("insert submission:", subErr); return respond({ error: "No pudimos guardar tus datos" }, 500); }

    // Contacto del CRM (sin duplicar) con la etiqueta de la landing y las respuestas en su ficha.
    try {
      const existing = await findContact(form.user_id, v.email, v.whatsapp);
      const { error } = existing
        ? await supabase.from("crm_contacts").update({
          name: v.name, phone: v.whatsapp, company: v.business,
          ...(v.email ? { email: v.email } : {}), // nunca borra el correo que el contacto ya tuviera
          tags: withVariantTag(Array.from(new Set([...((existing.tags ?? []) as string[]), MARKETING_TERMITE_TAG])), variant),
          custom_fields: { ...((existing.custom_fields as object) ?? {}), [form.id]: data },
        }).eq("id", existing.id)
        : await supabase.from("crm_contacts").insert({
          user_id: form.user_id, name: v.name, email: v.email || null, phone: v.whatsapp, company: v.business,
          tags: withVariantTag([MARKETING_TERMITE_TAG], variant), notes: null, custom_fields: { [form.id]: data },
        });
      if (error) throw error;
    } catch (e) {
      console.error("contacto (no crítico, el pedido ya está guardado):", e);
    }

    // Avisos (push al superadmin, etc.): los maneja la automatización de este formulario en Comunicaciones.
    await emitFormSubmitted(supabase, { form, data, email: v.email || null, phone: v.whatsapp || null });

    // Lead por Conversions API: solo para pedidos nuevos (el WhatsApp repetido ya salió arriba) y con el event_id del navegador, para que Meta deduplique
    // con el Lead del pixel. El token es el del pixel del kit de estimados (el mismo pixel que usa esta landing). Sin token configurado o sin event_id (página vieja) no se manda nada. Un fallo de Meta nunca afecta al pedido.
    const tracking = parseTracking(body);
    const capiToken = Deno.env.get("META_CAPI_ACCESS_TOKEN_ESTIMADOS");
    if (tracking && capiToken) {
      const userData = await buildUserData({
        name: v.name, whatsapp: v.whatsapp, location: v.location, email: v.email,
        ip, userAgent: req.headers.get("user-agent") ?? "", fbp: tracking.fbp, fbc: tracking.fbc,
      });
      const ok = await sendCapiEvent({
        pixelId: MARKETING_TERMITE_PIXEL_ID, accessToken: capiToken, eventName: "Lead", eventId: tracking.eventId, sourceUrl: tracking.sourceUrl,
        userData, customData: marketingTermiteLeadCustomData(variant),
      });
      console.log(`CAPI Lead ${ok ? "enviado" : "falló"}; user_data: ${Object.keys(userData).join(",")}; fbp/fbc: ${tracking.fbp ? "sí" : "no"}/${tracking.fbc ? "sí" : "no"}`);
    } else {
      console.log(`CAPI Lead omitido: ${capiToken ? "sin event_id del navegador" : "sin token META_CAPI_ACCESS_TOKEN_ESTIMADOS"}`);
    }

    return respond({ ok: true });
  } catch (e) {
    console.error("marketing-termite-request:", e);
    return respond({ error: "Error inesperado" }, 500);
  }
});
