import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCrmUser } from "../_shared/co-admin.ts";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const GRAPH = "https://graph.facebook.com/v21.0";
const TEMPLATE_MODEL = "claude-haiku-5-5";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

async function getAuthUser(req: Request) {
  const auth = req.headers.get("Authorization");
  if (!auth) return null;
  const { data: { user }, error } = await getCrmUser(supabase, auth.replace("Bearer ", ""));
  if (error || !user) return null;
  return user;
}

async function getConfig(userId: string) {
  const { data } = await supabase
    .from("crm_ai_agent_config")
    .select("waba_id, access_token, phone_number_id")
    .eq("user_id", userId)
    .maybeSingle();
  return data;
}

// ─── Submit template to Meta ──────────────────────────────────────────────────
async function submitToMeta(templateId: string, userId: string) {
  const cfg = await getConfig(userId);
  if (!cfg?.waba_id || !cfg?.access_token) {
    return { ok: false, error: "waba_not_configured" };
  }

  const { data: tmpl } = await supabase
    .from("crm_wa_templates")
    .select("*")
    .eq("id", templateId)
    .eq("user_id", userId)
    .single();
  if (!tmpl) return { ok: false, error: "template_not_found" };

  // Build Meta components
  const components: unknown[] = [];

  if (tmpl.header_type !== "NONE" && tmpl.header_text) {
    components.push({ type: "HEADER", format: tmpl.header_type, text: tmpl.header_text });
  }

  // Meta requires example values for every {{N}} variable or it returns INVALID_FORMAT
  const varNums = [...new Set(
    [...(tmpl.body_text as string).matchAll(/\{\{(\d+)\}\}/g)].map((m: RegExpMatchArray) => Number(m[1]))
  )].sort((a: number, b: number) => a - b);

  const bodyComponent: Record<string, unknown> = { type: "BODY", text: tmpl.body_text };
  if (varNums.length > 0) {
    const labels: string[] = tmpl.variable_labels ?? [];
    const missing = varNums.filter((num: number) => !labels[num - 1]?.trim());
    if (missing.length > 0) {
      return { ok: false, error: `Debes completar qué representa: ${missing.map((n: number) => `{{${n}}}`).join(", ")}` };
    }
    bodyComponent.example = { body_text: [varNums.map((num: number) => labels[num - 1].trim())] };
  }
  components.push(bodyComponent);

  if (tmpl.footer_text) {
    components.push({ type: "FOOTER", text: tmpl.footer_text });
  }

  const buttons: unknown[] = (tmpl.buttons ?? []).map((b: any) => {
    if (b.type === "QUICK_REPLY") return { type: "QUICK_REPLY", text: b.text };
    if (b.type === "URL")         return { type: "URL", text: b.text, url: b.url };
    if (b.type === "PHONE_NUMBER") return { type: "PHONE_NUMBER", text: b.text, phone_number: b.phone_number };
    return b;
  });
  if (buttons.length > 0) {
    components.push({ type: "BUTTONS", buttons });
  }

  const payload = {
    name: tmpl.name,
    language: tmpl.language,
    category: tmpl.category,
    components,
  };

  const res = await fetch(`${GRAPH}/${cfg.waba_id}/message_templates`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const metaJson = await res.json();

  if (!res.ok) {
    const errMsg = metaJson?.error?.message ?? `Meta ${res.status}`;
    const errDetail = metaJson?.error?.error_data?.details ?? metaJson?.error?.error_user_msg ?? null;
    const fullMsg = errDetail ? `${errMsg}: ${errDetail}` : errMsg;
    console.error("[manage-wa-templates] Meta rejected payload:", JSON.stringify(payload));
    console.error("[manage-wa-templates] Meta error:", JSON.stringify(metaJson));
    await supabase.from("crm_wa_templates").update({
      local_status: "DRAFT",
      rejection_reason: fullMsg,
      updated_at: new Date().toISOString(),
    }).eq("id", templateId);
    return { ok: false, error: fullMsg, meta: metaJson };
  }

  // Meta returns { id, status } — status can be PENDING or APPROVED (instant)
  const metaTemplateId = String(metaJson.id ?? "");
  const metaStatus: string = metaJson.status ?? "PENDING";
  const localStatus = metaStatus === "APPROVED" ? "APPROVED" : "PENDING";

  await supabase.from("crm_wa_templates").update({
    meta_template_id: metaTemplateId,
    local_status: localStatus,
    meta_status: metaStatus,
    rejection_reason: null,
    updated_at: new Date().toISOString(),
  }).eq("id", templateId);

  return { ok: true, meta_template_id: metaTemplateId, status: localStatus };
}

// ─── Sync status from Meta ────────────────────────────────────────────────────
type MetaComponent = {
  type: string;
  format?: string;
  text?: string;
  buttons?: Array<Record<string, unknown>>;
};
type MetaTemplate = {
  id: string;
  name: string;
  status: string;
  category?: string;
  language?: string;
  rejected_reason?: string;
  components?: MetaComponent[];
};

const CATEGORIES = new Set(["MARKETING", "UTILITY", "AUTHENTICATION"]);
const HEADER_TYPES = new Set(["TEXT", "IMAGE", "VIDEO", "DOCUMENT", "LOCATION"]);

function toLocalStatus(status: string) {
  if (status === "APPROVED") return "APPROVED";
  if (status === "REJECTED") return "REJECTED";
  if (status === "PAUSED" || status === "DISABLED") return "PAUSED";
  return "PENDING";
}

// Plantilla de Meta → fila del CRM (sin user_id ni estado).
function fromMeta(mt: MetaTemplate) {
  const comps = mt.components ?? [];
  const header = comps.find(c => c.type === "HEADER");
  const body = comps.find(c => c.type === "BODY");
  const footer = comps.find(c => c.type === "FOOTER");
  const buttons = (comps.find(c => c.type === "BUTTONS")?.buttons ?? []).map(b => {
    const out: Record<string, unknown> = { type: b.type, text: b.text ?? "" };
    if (b.url) out.url = b.url;
    if (b.phone_number) out.phone_number = b.phone_number;
    return out;
  });
  const category = CATEGORIES.has(mt.category ?? "") ? mt.category! : "UTILITY";
  const headerType = header?.format && HEADER_TYPES.has(header.format) ? header.format : "NONE";
  return {
    name: mt.name,
    category,
    language: mt.language ?? "es",
    header_type: headerType,
    header_text: headerType === "TEXT" ? (header?.text ?? null) : null,
    body_text: body?.text ?? "",
    footer_text: footer?.text ?? null,
    buttons,
    usage_context: category === "MARKETING" ? "remarketing" : "notification",
  };
}

// Trae todas las plantillas de la WABA: actualiza estado y categoría de las que ya
// están en el CRM e importa las que solo existen en Meta (creadas en el Business
// Manager o desde otra herramienta).
async function syncStatus(userId: string) {
  const cfg = await getConfig(userId);
  if (!cfg?.waba_id || !cfg?.access_token) {
    return { ok: false, error: "waba_not_configured" };
  }

  const metaTemplates: MetaTemplate[] = [];
  let next: string | null =
    `${GRAPH}/${cfg.waba_id}/message_templates?fields=id,name,status,category,language,components,rejected_reason&limit=100`;
  for (let page = 0; next && page < 20; page++) {
    const res = await fetch(next, { headers: { Authorization: `Bearer ${cfg.access_token}` } });
    if (!res.ok) return { ok: false, error: `Meta ${res.status}` };
    const body = await res.json() as { data?: MetaTemplate[]; paging?: { next?: string } };
    metaTemplates.push(...(body.data ?? []));
    next = body.paging?.next ?? null;
  }
  if (!metaTemplates.length) return { ok: true, synced: 0, imported: 0 };

  const { data: local } = await supabase
    .from("crm_wa_templates")
    .select("meta_template_id")
    .eq("user_id", userId)
    .not("meta_template_id", "is", null);
  const known = new Set((local ?? []).map(r => String(r.meta_template_id)));

  let synced = 0;
  let imported = 0;
  for (const mt of metaTemplates) {
    if (mt.status === "PENDING_DELETION" || mt.status === "DELETED") continue;
    const status = {
      local_status: toLocalStatus(mt.status),
      meta_status: mt.status,
      rejection_reason: (mt.rejected_reason && mt.rejected_reason !== "NONE") ? mt.rejected_reason : null,
      updated_at: new Date().toISOString(),
    };

    if (known.has(String(mt.id))) {
      // Meta puede recategorizar una plantilla (p. ej. Utilidad → Marketing).
      const category = CATEGORIES.has(mt.category ?? "") ? { category: mt.category } : {};
      const { count } = await supabase
        .from("crm_wa_templates")
        .update({ ...status, ...category })
        .eq("user_id", userId)
        .eq("meta_template_id", String(mt.id))
        .select("id", { count: "exact", head: true });
      if ((count ?? 0) > 0) synced++;
      continue;
    }

    const { error } = await supabase
      .from("crm_wa_templates")
      .insert({ ...fromMeta(mt), ...status, user_id: userId, meta_template_id: String(mt.id) });
    if (error) console.error("[manage-wa-templates] import", mt.name, error.message);
    else imported++;
  }

  return { ok: true, synced, imported };
}

// ─── Delete template from Meta + DB ──────────────────────────────────────────
async function deleteTemplate(templateId: string, userId: string) {
  const { data: tmpl } = await supabase
    .from("crm_wa_templates")
    .select("meta_template_id, name")
    .eq("id", templateId)
    .eq("user_id", userId)
    .single();

  if (!tmpl) return { ok: false, error: "not_found" };

  if (tmpl.meta_template_id) {
    const cfg = await getConfig(userId);
    if (cfg?.waba_id && cfg?.access_token) {
      await fetch(
        `${GRAPH}/${cfg.waba_id}/message_templates?name=${encodeURIComponent(tmpl.name)}&hsm_id=${tmpl.meta_template_id}`,
        { method: "DELETE", headers: { Authorization: `Bearer ${cfg.access_token}` } },
      ).catch(() => {});
    }
  }

  const { error } = await supabase
    .from("crm_wa_templates")
    .delete()
    .eq("id", templateId)
    .eq("user_id", userId);

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

// ─── Rewrite template body with AI ───────────────────────────────────────────
async function rewriteTemplate(bodyText: string, category: string, userId: string) {
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return { ok: false, error: "ANTHROPIC_API_KEY no configurada" };

  const isMarketing = category === "MARKETING";
  const systemPrompt = isMarketing
    ? `Eres un experto en plantillas de WhatsApp Business. Reescribe mensajes de marketing para que Meta los apruebe.
Reglas obligatorias:
- Saludo directo y claro, sin preguntas que impliquen conversación previa (evita "¿Lograste revisar...?")
- Propuesta de valor clara y concisa
- Sin urgencia artificial ("solo hoy", "últimas horas")
- Conserva exactamente las mismas variables {{1}}, {{2}}... en las mismas posiciones
- El texto NO incluye botones (van separados)
- Menciona que hay una opción de "No, gracias" al final (el botón de opt-out lo agrega el sistema)
- Máximo 160 caracteres idealmente
- Español natural y profesional
Responde ÚNICAMENTE con el texto del mensaje reescrito, sin explicaciones.`
    : `Eres un experto en plantillas de WhatsApp Business. Reescribe mensajes utilitarios (citas, recordatorios, confirmaciones) para que Meta los apruebe.
Reglas obligatorias:
- Tono informativo, NO promocional
- Claro sobre qué acción o información comunica (cita, pago, confirmación)
- Sin lenguaje de ventas
- Conserva exactamente las mismas variables {{1}}, {{2}}... en las mismas posiciones
- Español natural y profesional
Responde ÚNICAMENTE con el texto del mensaje reescrito, sin explicaciones.`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: TEMPLATE_MODEL,
      max_tokens: 1024,
      output_config: { effort: "medium" },
      system: systemPrompt,
      messages: [{ role: "user", content: `Reescribe esta plantilla:\n\n${bodyText}` }],
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    console.error("[manage-wa-templates] Anthropic error:", err);
    return { ok: false, error: "Error al llamar a la IA" };
  }

  const data = await res.json();
  const rewritten: string = data.content?.find((b: any) => b.type === "text")?.text?.trim() ?? "";
  if (!rewritten) return { ok: false, error: "La IA no devolvió contenido" };
  return { ok: true, rewritten };
}

// ─── Entry point ──────────────────────────────────────────────────────────────
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const user = await getAuthUser(req);
  if (!user) return json({ error: "unauthorized" }, 401);

  const url  = new URL(req.url);
  const action = url.searchParams.get("action");

  if (req.method === "POST") {
    let body: any = {};
    try { body = await req.json(); } catch { /* no body */ }

    if (action === "submit") {
      const result = await submitToMeta(body.template_id, user.id);
      return json(result, result.ok ? 200 : 502);
    }

    if (action === "sync") {
      const result = await syncStatus(user.id);
      return json(result, result.ok ? 200 : 502);
    }

    if (action === "rewrite") {
      const result = await rewriteTemplate(body.body_text ?? "", body.category ?? "MARKETING", user.id);
      return json(result, result.ok ? 200 : 500);
    }
  }

  if (req.method === "DELETE") {
    const templateId = url.searchParams.get("id");
    if (!templateId) return json({ error: "missing id" }, 400);
    const result = await deleteTemplate(templateId, user.id);
    return json(result, result.ok ? 200 : 400);
  }

  return json({ error: "not_found" }, 404);
});
