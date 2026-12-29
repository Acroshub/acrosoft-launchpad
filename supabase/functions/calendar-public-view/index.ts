/**
 * Datos de la vista pública de solo lectura de un calendario (/calendario/:token).
 *
 * Para ver hacen falta dos cosas: la clave secreta del link (crm_calendar_config.public_view_token, o su versión corta
 * public_view_code) y la contraseña del calendario. El código corto nunca sustituye a la contraseña. La contraseña se ingresa una vez por dispositivo (action "unlock" → sesión de 30 días). El
 * superadmin con su sesión del CRM abierta entra sin contraseña.
 *
 * Sobre el calendario solo lee. No expone el dueño, las notas internas, el motivo de los bloqueos ni los eventos de
 * Google Calendar.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { PUBLIC_CORS_HEADERS } from "../_shared/cors.ts";
import { isValidDate } from "../_shared/validate.ts";
import { isTenantSuspended } from "../_shared/tenant-access.ts";
import { appointmentAnswers } from "../_shared/appointment-answers.ts";
import { getCrmUser } from "../_shared/co-admin.ts";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const TOKEN_RE = /^[a-f0-9]{32,64}$/;
// Link corto (/c/<código>): 8 caracteres de un alfabeto sin i, l, o, 0 ni 1. Abre el mismo calendario que el token.
const CODE_RE = /^[a-hj-km-np-z2-9]{8}$/;
const SESSION_RE = /^[a-f0-9]{64}$/;
const SESSION_DAYS = 30;
const MAX_RANGE_DAYS = 70;

function respond(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...PUBLIC_CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function isAdminRequest(req: Request): Promise<boolean> {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (jwt.split(".").length !== 3) return false;
  const { data, error } = await getCrmUser(supabase, jwt);
  if (error || !data.user) return false;
  const { data: adminId } = await supabase.rpc("get_admin_user_id");
  return !!adminId && adminId === data.user.id;
}

async function hasSession(calendarId: string, session: unknown): Promise<boolean> {
  if (typeof session !== "string" || !SESSION_RE.test(session)) return false;
  const { data, error } = await supabase
    .from("crm_calendar_view_sessions")
    .select("token_hash")
    .eq("token_hash", await sha256Hex(session))
    .eq("calendar_id", calendarId)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

/** Límites contra adivinar la contraseña. Si no se pueden comprobar, no se deja probar. */
async function canTryPassword(calendarId: string, clientIp: string): Promise<boolean> {
  for (const [key, seconds, max] of [
    [`calendar-unlock:${calendarId}:${clientIp}`, 900, 8],
    // Por calendario, sin importar la IP (que quien llama puede falsear).
    [`calendar-unlock:${calendarId}`, 3600, 60],
  ] as const) {
    const { data, error } = await supabase.rpc("check_rate_limit", { p_key: key, p_window_seconds: seconds, p_max_count: max });
    if (error) throw error;
    if (data === false) return false;
  }
  return true;
}

async function unlock(calendarId: string, password: unknown, clientIp: string) {
  if (typeof password !== "string" || !password || password.length > 72) return respond({ error: "wrong_password" }, 401);
  if (!await canTryPassword(calendarId, clientIp)) return respond({ error: "too_many_attempts" }, 429);

  const { data: ok, error } = await supabase.rpc("verify_calendar_view_password", {
    p_calendar_id: calendarId,
    p_password: password,
  });
  if (error) throw error;
  if (ok !== true) return respond({ error: "wrong_password" }, 401);

  const session = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
  await supabase.from("crm_calendar_view_sessions").delete()
    .eq("calendar_id", calendarId).lt("expires_at", new Date().toISOString());
  const { error: insertError } = await supabase.from("crm_calendar_view_sessions").insert({
    token_hash: await sha256Hex(session),
    calendar_id: calendarId,
    expires_at: new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString(),
  });
  if (insertError) throw insertError;
  return respond({ session });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: PUBLIC_CORS_HEADERS });

  let body: { action?: unknown; token?: unknown; code?: unknown; from?: unknown; to?: unknown; session?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return respond({ error: "JSON inválido" }, 400);
  }

  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    ?? req.headers.get("x-real-ip")
    ?? "unknown";
  const { data: allowed, error: rlErr } = await supabase.rpc("check_rate_limit", {
    p_key: `calendar-public-view:${clientIp}`,
    p_window_seconds: 3600,
    p_max_count: 600,
  });
  if (rlErr) console.error("rate_limit check error (non-blocking):", rlErr);
  if (allowed === false) return respond({ error: "Demasiadas solicitudes. Intenta más tarde." }, 429);

  const { action, token, code, from, to, session, password } = body ?? {};
  // El link se identifica con el token largo o con el código corto (en minúsculas: quien lo teclea puede usar mayúsculas).
  const shortCode = typeof code === "string" ? code.trim().toLowerCase() : null;
  const byCode = shortCode !== null && CODE_RE.test(shortCode);
  const byToken = typeof token === "string" && TOKEN_RE.test(token);
  if (!byCode && !byToken) return respond({ error: "Link no válido" }, 404);
  const isUnlock = action === "unlock";
  if (!isUnlock) {
    if (!isValidDate(from) || !isValidDate(to)) return respond({ error: "Rango de fechas inválido" }, 400);
    const days = (Date.parse(to as string) - Date.parse(from as string)) / 86_400_000;
    if (days < 0 || days > MAX_RANGE_DAYS) return respond({ error: "Rango de fechas inválido" }, 400);
  }

  try {
    const { data: calendar, error: calError } = await supabase
      .from("crm_calendar_config")
      .select("id, user_id, name, duration_min, availability, timezone, language, linked_form_id")
      .eq(byCode ? "public_view_code" : "public_view_token", byCode ? shortCode : token as string)
      .maybeSingle();
    if (calError) throw calError;
    if (!calendar || await isTenantSuspended(supabase, calendar.user_id)) {
      return respond({ error: "Link no válido" }, 404);
    }

    // Sin contraseña configurada el link no abre: la contraseña es obligatoria.
    const { data: access, error: accessError } = await supabase
      .from("crm_calendar_view_access")
      .select("calendar_id")
      .eq("calendar_id", calendar.id)
      .maybeSingle();
    if (accessError) throw accessError;
    if (!access) return respond({ error: "Link no válido" }, 404);

    if (isUnlock) return await unlock(calendar.id, password, clientIp);

    if (!await hasSession(calendar.id, session) && !await isAdminRequest(req)) {
      const { data: profile } = await supabase
        .from("crm_business_profile").select("business_name, logo_url").eq("user_id", calendar.user_id).maybeSingle();
      return respond({
        error: "password_required",
        calendar: { name: calendar.name, businessName: profile?.business_name ?? null, logoUrl: profile?.logo_url ?? null },
      }, 401);
    }

    const [apptsRes, blocksRes, profileRes, formRes] = await Promise.all([
      supabase
        .from("crm_appointments")
        .select("id, date, hour, minute, duration_min, form_answers, contact_id")
        .eq("calendar_id", calendar.id)
        .gte("date", from as string)
        .lte("date", to as string)
        .neq("status", "cancelled")
        .order("date", { ascending: true }),
      supabase
        .from("crm_blocked_slots")
        .select("id, type, date, start_hour, start_minute, end_hour, end_minute, range_start, range_end")
        .eq("calendar_id", calendar.id),
      supabase.from("crm_business_profile").select("business_name, logo_url").eq("user_id", calendar.user_id).maybeSingle(),
      calendar.linked_form_id
        ? supabase.from("crm_forms").select("fields").eq("id", calendar.linked_form_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    if (apptsRes.error) throw apptsRes.error;
    if (blocksRes.error) throw blocksRes.error;

    const appts = apptsRes.data ?? [];
    const contactIds = [...new Set(appts.map((a) => a.contact_id).filter(Boolean))] as string[];
    const contacts = new Map<string, Record<string, unknown>>();
    if (contactIds.length) {
      const { data, error } = await supabase
        .from("crm_contacts")
        .select("id, name, email, phone, company, custom_fields")
        .eq("user_id", calendar.user_id)
        .in("id", contactIds);
      if (error) throw error;
      for (const c of data ?? []) contacts.set(c.id as string, c);
    }

    return respond({
      calendar: {
        name: calendar.name,
        businessName: profileRes.data?.business_name ?? null,
        logoUrl: profileRes.data?.logo_url ?? null,
        duration_min: calendar.duration_min,
        availability: calendar.availability,
        timezone: calendar.timezone,
        language: calendar.language,
      },
      appointments: appts.map((a) => {
        const contact = a.contact_id ? contacts.get(a.contact_id) : null;
        return {
          id: a.id,
          date: a.date,
          hour: a.hour,
          minute: a.minute ?? 0,
          duration_min: a.duration_min,
          name: (contact?.name as string | undefined) || "Sin nombre",
          answers: appointmentAnswers({
            stored: a.form_answers,
            contact,
            formId: calendar.linked_form_id,
            fields: formRes.data?.fields,
          }),
        };
      }),
      blockedSlots: blocksRes.data ?? [],
    });
  } catch (err) {
    console.error(err);
    return respond({ error: "Internal server error" }, 500);
  }
});
