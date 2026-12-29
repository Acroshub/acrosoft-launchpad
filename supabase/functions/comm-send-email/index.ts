import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";
import { isMySubaccount } from "../_shared/account-access.ts";
import { getCrmUser } from "../_shared/co-admin.ts";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/**
 * POST /functions/v1/comm-send-email     (verify_jwt = true)
 *
 * Correo escrito a mano desde Comunicaciones. Solo el superadmin.
 * Sale a nombre de la cuenta elegida (la principal o una subcuenta suya) y las respuestas van al correo de esa
 * cuenta en Mi Cuenta (no se reciben en el CRM). Queda en crm_comm_messages, en el hilo de la persona.
 *
 * Body: { to, subject, body, account_id?, contact_id?, phone? }
 *   phone: clave del hilo (solo dígitos con código de país) para que el correo se junte con sus SMS y WhatsApp.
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

  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) return respond({ error: "El servicio de correo no está configurado" }, 500);

  try {
    const input = await req.json().catch(() => ({}));
    const to = String(input?.to ?? "").trim().toLowerCase();
    const subject = String(input?.subject ?? "").trim().slice(0, 200);
    const message = String(input?.body ?? "").trim().slice(0, 20_000);
    const accountId = typeof input?.account_id === "string" && input.account_id ? input.account_id : adminId;
    const contactId = typeof input?.contact_id === "string" && input.contact_id ? input.contact_id : null;
    const digits = String(input?.phone ?? "").replace(/\D/g, "");
    const phone = digits.length >= 7 && digits.length <= 15 ? digits : null;

    if (!EMAIL_RE.test(to)) return respond({ error: "Correo de destino inválido" }, 400);
    if (!subject) return respond({ error: "Falta el asunto" }, 400);
    if (!message) return respond({ error: "El mensaje está vacío" }, 400);
    if (accountId !== adminId && !(await isMySubaccount(supabase, caller.id, accountId))) {
      return respond({ error: "Cuenta no encontrada" }, 404);
    }
    if (contactId) {
      const { data: c } = await supabase.from("crm_contacts").select("user_id").eq("id", contactId).maybeSingle();
      if (!c || c.user_id !== accountId) return respond({ error: "Contacto no encontrado" }, 404);
    }

    const { data: profile } = await supabase.from("crm_business_profile")
      .select("business_name, contact_email").eq("user_id", accountId).maybeSingle();
    const brand = String(profile?.business_name ?? "").replace(/[<>"]/g, "").trim().slice(0, 60) || "Acros Software";
    const replyTo = String(profile?.contact_email ?? "").trim();
    const from = `${brand} <${Deno.env.get("RESEND_FROM_EMAIL") ?? "noreply@acrosoftlabs.com"}>`;

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from, to: [to], subject, html: emailHtml(message, brand),
        ...(EMAIL_RE.test(replyTo) ? { reply_to: replyTo } : {}),
      }),
    });
    const out = await res.json().catch(() => ({}));
    const error = res.ok ? null : `Correo ${res.status}: ${String(out?.message ?? out?.error ?? "").slice(0, 200)}`;

    const { data: row, error: logError } = await supabase.from("crm_comm_messages").insert({
      channel: "email", direction: "out", source: "manual", account_id: accountId, contact_id: contactId,
      phone, email: to, subject, body: message, status: error ? "failed" : "sent", error, provider_id: out?.id ?? null,
    }).select("id").single();
    if (logError) console.error("[comm-send-email] historial", logError.message);

    if (error) return respond({ error }, 502);
    return respond({ id: row?.id ?? null });
  } catch (e) {
    console.error("[comm-send-email]", e);
    return respond({ error: "No se pudo enviar el correo" }, 500);
  }
});

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// Mismo diseño que los correos de Automatizaciones.
function emailHtml(message: string, brand: string): string {
  return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:system-ui,-apple-system,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:40px 20px;"><tr><td align="center">
    <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;">
      <tr><td style="background:#18181b;padding:20px 32px;"><p style="margin:0;color:#ffffff;font-size:17px;font-weight:600;">${escapeHtml(brand)}</p></td></tr>
      <tr><td style="padding:32px;"><p style="margin:0;font-size:15px;color:#18181b;line-height:1.6;white-space:pre-wrap">${escapeHtml(message)}</p></td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}
