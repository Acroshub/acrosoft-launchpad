/**
 * Motor de las Automatizaciones (sección Comunicaciones del CRM).
 *
 * Lo llaman pg_cron (cada minuto, solo si hay trabajo) y las funciones que emiten eventos (automation-events.ts).
 * En cada llamada:
 *   1. Convierte los eventos pendientes en ejecuciones de las automatizaciones activas que coinciden.
 *   2. Dispara los disparadores por tiempo: antes/después de la cita (una vez por cita) y Horario (una vez por turno).
 *   3. Avanza las ejecuciones que toca: esperas, condiciones y acciones (push, email, WhatsApp, SMS).
 *      Los SMS, correos y WhatsApp sin chat quedan en crm_comm_messages (historial de Comunicaciones).
 *
 * Una acción que falla no detiene el flujo: se anota en la automatización (errors_count / last_error) y se sigue.
 * Las ejecuciones y los eventos se borran al terminar: de ellos no queda historial.
 *
 * Cuenta pausada (tenant-access.ts): no se dispara ni se envía nada en su nombre. Lo que tenía en curso se descarta, para
 * que al reactivarla no salgan de golpe avisos viejos; los disparadores por tiempo vuelven solos con las citas futuras.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireInternal } from "../_shared/internal-auth.ts";
import { sendPushToUsers } from "../_shared/push.ts";
import { getSuspendedTenantIds } from "../_shared/tenant-access.ts";
import { isBsuid, normalizeWaIdentifier, recipientField } from "../_shared/wa-recipient.ts";
import { appointmentAnswers } from "../_shared/appointment-answers.ts";
import { formatWhen } from "../_shared/booking-meta.ts";
import {
  DEFAULT_TZ, UNIT_MS, answerVarKey, appointmentSendAt, relativeDayVars, smsBody, usPhoneE164, appointmentOffsetMinutes, noReplyMinutes, branchPath, evaluateCondition, nextPath,
  agendaDetail, agendaWhatsApp, agendaWhatsAppResumen, appointmentAddress, displayPhone, clock12, fitWaTemplateParams, localDate, renderTemplate, splitPhones, waTemplateParam, scheduleSlotDue, stepAt, triggerMatchesEvent, waitUntil, wallClockToUtc,
  type Step, type StepPath, type Trigger, type TriggerType, type Vars,
} from "../_shared/automation-core.ts";

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const GRAPH = "https://graph.facebook.com/v21.0";
const SITE_URL = (Deno.env.get("SITE_URL") ?? "").replace(/\/$/, "");
const TIME_BUDGET_MS = 40_000;
// Twilio: el SID y el token son secretos de la función; el número toll-free de Acros Software va por defecto.
const TWILIO_SID = Deno.env.get("TWILIO_ACCOUNT_SID") ?? "";
const TWILIO_TOKEN = Deno.env.get("TWILIO_AUTH_TOKEN") ?? "";
const TWILIO_FROM = Deno.env.get("TWILIO_FROM_NUMBER") ?? "+18334826013";

const SCHEDULED: TriggerType[] = ["appointment_before", "appointment_after", "schedule", "wa_no_reply"];

interface Automation {
  id: string; user_id: string; status: string; triggers: Trigger[] | null; activated_at: string | null;
}
interface EventRow { id: string; user_id: string; type: TriggerType; contact_id: string | null; payload: Record<string, unknown> }
interface RunRow {
  id: string; automation_id: string; user_id: string; contact_id: string | null;
  payload: Record<string, unknown>; steps: Step[]; cursor: StepPath; status: "running" | "waiting";
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v)).trim();
const triggersOf = (a: Automation): Trigger[] => (Array.isArray(a.triggers) ? a.triggers : []);

// ─── Cachés de esta invocación ───────────────────────────────────────────────────────────────────

const memo = new Map<string, Promise<unknown>>();
function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  if (!memo.has(key)) memo.set(key, load());
  return memo.get(key) as Promise<T>;
}

const getAdminId = () => cached("admin", async () => {
  const { data } = await supabase.rpc("get_admin_user_id");
  return (data as string | null) ?? null;
});

const isPaused = async (userId: string) => (await cached("paused", () => getSuspendedTenantIds(supabase))).has(userId);

const getUserEmail = (userId: string) => cached(`email:${userId}`, async () => {
  const { data } = await supabase.auth.admin.getUserById(userId);
  return data?.user?.email ?? null;
});

const getProfile = (userId: string) => cached(`profile:${userId}`, async () => {
  const { data } = await supabase.from("crm_business_profile").select("business_name, timezone").eq("user_id", userId).maybeSingle();
  return (data ?? null) as { business_name: string | null; timezone: string | null } | null;
});

async function accountName(userId: string): Promise<string> {
  const p = await getProfile(userId);
  return str(p?.business_name) || str(await getUserEmail(userId));
}

async function accountTz(userId: string): Promise<string> {
  return str((await getProfile(userId))?.timezone) || DEFAULT_TZ;
}

// ─── Contacto del evento ─────────────────────────────────────────────────────────────────────────

async function findContactId(userId: string, payload: Record<string, unknown>): Promise<string | null> {
  const email = str(payload.contact_email).toLowerCase();
  const phone = str(payload.contact_phone);
  if (email) {
    const { data } = await supabase.from("crm_contacts").select("id").eq("user_id", userId).ilike("email", email)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (data?.id) return data.id as string;
  }
  if (phone) {
    const digits = normalizeWaIdentifier(phone);
    const { data } = await supabase.from("crm_contacts").select("id, phone").eq("user_id", userId)
      .ilike("phone", `%${digits.slice(-8)}%`).order("created_at", { ascending: false }).limit(5);
    const hit = (data ?? []).find((c) => normalizeWaIdentifier(str(c.phone)).endsWith(digits.slice(-8)));
    if (hit) return hit.id as string;
  }
  return null;
}

// ─── Variables ───────────────────────────────────────────────────────────────────────────────────

async function buildVars(run: RunRow): Promise<{ vars: Vars; contact: Record<string, unknown> | null }> {
  const p = run.payload ?? {};
  const vars: Vars = {
    "cuenta.nombre": await accountName(run.user_id),
    "cuenta.telefono": displayPhone(await getAccountPhone(run.user_id)),
  };

  const contactId = run.contact_id ?? await findContactId(run.user_id, p);
  let contact: Record<string, unknown> | null = null;
  if (contactId) {
    const { data } = await supabase.from("crm_contacts").select("id, name, email, phone, company, tags, custom_fields")
      .eq("id", contactId).maybeSingle();
    contact = data ?? null;
  }
  if (contact) {
    vars["contacto.nombre"] = str(contact.name);
    vars["contacto.email"] = str(contact.email);
    vars["contacto.telefono"] = str(contact.phone);
    vars["contacto.empresa"] = str(contact.company);
    vars["contacto.etiquetas"] = ((contact.tags as string[] | null) ?? []).join(", ");
  } else {
    if (p.contact_email) vars["contacto.email"] = str(p.contact_email);
    if (p.contact_phone) vars["contacto.telefono"] = str(p.contact_phone);
    if (p.contact_name) vars["contacto.nombre"] = str(p.contact_name);
  }

  // Formulario
  if (p.form_id) {
    vars["formulario.nombre"] = str(p.form_name);
    const answers = Array.isArray(p.answers) ? (p.answers as { label: string; value: string }[]) : [];
    vars["formulario.respuestas"] = answers.map((a) => `• ${a.label}: ${a.value}`).join("\n");
    for (const a of answers) vars[answerVarKey(a.label)] = str(a.value);
  }

  // Cita (se lee de nuevo: pudo cambiar de hora o cancelarse mientras se esperaba)
  if (p.appointment_id) {
    const { data: row } = await supabase.from("crm_appointments")
      .select("id, date, hour, minute, status, calendar_id, form_answers").eq("id", p.appointment_id).maybeSingle();
    // Cita que ya no existe: el asistente del dueño cancela borrándola y deja sus datos en el evento (appointment_snapshot).
    type ApptRow = { id: string; date: string; hour: number; minute: number | null; status: string; calendar_id: string | null; form_answers: unknown };
    const snapshot = p.appointment_snapshot && typeof p.appointment_snapshot === "object" ? p.appointment_snapshot as Omit<ApptRow, "id" | "status"> : null;
    const appt: ApptRow | null = row ?? (snapshot ? { ...snapshot, id: String(p.appointment_id), status: "cancelled" } : null);
    if (appt) {
      const { data: cal } = appt.calendar_id
        ? await supabase.from("crm_calendar_config").select("name, timezone, public_view_token, public_view_code, linked_form_id").eq("id", appt.calendar_id).maybeSingle()
        : { data: null };
      const tz = str(cal?.timezone) || DEFAULT_TZ;
      const [y, m, d] = String(appt.date).split("-").map(Number);
      const startMs = wallClockToUtc(y, m, d, appt.hour, appt.minute ?? 0, tz);
      let fields: unknown = null;
      if (cal?.linked_form_id) {
        const { data: f } = await supabase.from("crm_forms").select("fields").eq("id", cal.linked_form_id).maybeSingle();
        fields = f?.fields ?? null;
      }
      const answers = appointmentAnswers({ stored: appt.form_answers, contact: contact as never, formId: cal?.linked_form_id, fields });
      vars["cita.fecha_hora"] = formatWhen(startMs, tz);
      vars["cita.fecha_hora_en"] = `${new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric" }).format(new Date(startMs))} at ${
        new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(startMs))}`;
      vars["cita.fecha"] = new Intl.DateTimeFormat("es", { timeZone: tz, weekday: "long", day: "numeric", month: "long" }).format(new Date(startMs));
      vars["cita.hora"] = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(startMs));
      Object.assign(vars, relativeDayVars(startMs, Date.now(), tz));
      vars["cita.calendario"] = str(cal?.name);
      vars["cita.estado"] = appt.status === "cancelled" ? "Cancelada" : "Confirmada";
      vars["cita.respuestas"] = answers.map((a) => `• ${a.label}: ${a.value}`).join("\n");
      const { address, zip } = appointmentAddress(answers);
      vars["cita.direccion"] = address;
      vars["cita.codigo_postal"] = zip;
      for (const a of answers) vars[answerVarKey(a.label)] ??= str(a.value);
      if (cal?.public_view_token) {
        // Link corto si el calendario ya lo tiene; el largo sigue siendo el respaldo.
        const path = `${cal.public_view_code ? `/c/${cal.public_view_code}` : `/calendario/${cal.public_view_token}`}?cita=${appt.id}&fecha=${appt.date}`;
        vars["cita.enlace"] = SITE_URL ? `${SITE_URL}${path}` : path;
      }
    }
  }

  // Venta
  if (p.sale_id) {
    const { data: sale } = await supabase.from("crm_sales")
      .select("service_name, product_name, course_name, notes, amount, currency, status, is_paid").eq("id", p.sale_id).maybeSingle();
    if (sale) {
      vars["venta.concepto"] = str(sale.service_name) || str(sale.product_name) || str(sale.course_name) || str(sale.notes);
      vars["venta.monto"] = `${Number(sale.amount ?? 0).toLocaleString("en-US", { maximumFractionDigits: 2 })} ${str(sale.currency)}`.trim();
      vars["venta.estado"] = str(sale.status) || (sale.is_paid ? "Pagada" : "Pendiente");
    }
  }

  // WhatsApp IA y etiquetas
  if (p.mensaje_texto !== undefined) vars["mensaje.texto"] = str(p.mensaje_texto);
  if (p.icono_modo !== undefined) vars["mensaje.icono_modo"] = str(p.icono_modo);
  if (p.remitente !== undefined) vars["mensaje.remitente"] = str(p.remitente);
  if (p.aviso_titulo !== undefined) vars["aviso.titulo"] = str(p.aviso_titulo);
  if (p.aviso_texto !== undefined) vars["aviso.texto"] = str(p.aviso_texto);
  if (p.tag !== undefined) vars["etiqueta.nombre"] = str(p.tag);

  // Agenda del día: solo si algún paso la usa (es una consulta más).
  if (JSON.stringify(run.steps ?? []).includes("agenda.")) Object.assign(vars, await agendaVars(run.user_id));

  return { vars, contact };
}

/** Citas confirmadas de hoy (fecha local de la cuenta), en orden de hora. */
async function agendaVars(userId: string): Promise<Vars> {
  const tz = await accountTz(userId);
  const now = Date.now();
  const today = localDate(now, tz).key;
  const { data } = await supabase.from("crm_appointments")
    .select("hour, minute, form_answers, contact_id, calendar_id, crm_contacts(name, phone, email, company, custom_fields), crm_calendar_config(name, linked_form_id, public_view_code, public_view_token)")
    .eq("user_id", userId).eq("date", today).eq("status", "confirmed")
    .order("hour").order("minute");
  // deno-lint-ignore no-explicit-any
  const rows = (data ?? []) as any[];
  const one = <T>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);
  // Campos de los formularios vinculados (para las citas viejas sin copia de respuestas)
  const formIds = [...new Set(rows.map((r) => one<{ linked_form_id: string | null }>(r.crm_calendar_config)?.linked_form_id).filter(Boolean))] as string[];
  const fieldsByForm = new Map<string, unknown>();
  if (formIds.length) {
    const { data: forms } = await supabase.from("crm_forms").select("id, fields").in("id", formIds);
    for (const f of forms ?? []) fieldsByForm.set(f.id as string, f.fields);
  }
  const entries = rows.map((r) => {
    const c = one<{ name: string | null; phone: string | null }>(r.crm_contacts);
    const formId = one<{ linked_form_id: string | null }>(r.crm_calendar_config)?.linked_form_id ?? null;
    return {
      hour: r.hour, minute: r.minute ?? 0, contactName: c?.name, contactPhone: c?.phone,
      answers: appointmentAnswers({ stored: r.form_answers, contact: c as never, formId, fields: formId ? fieldsByForm.get(formId) : null }),
    };
  });
  // Enlace al calendario público de cada calendario con citas hoy (en orden), con su contraseña, para el resumen de
  // WhatsApp. Sin dirección del sitio no hay enlace que valga (llegaría como una ruta suelta) y se manda la lista.
  const links: { name: string | null; url: string; password: string | null }[] = [];
  if (SITE_URL) {
    const seen = new Set<string>();
    for (const r of rows) {
      const cal = one<{ name: string | null; public_view_code: string | null; public_view_token: string | null }>(r.crm_calendar_config);
      if (!r.calendar_id || seen.has(r.calendar_id) || !(cal?.public_view_code || cal?.public_view_token)) continue;
      seen.add(r.calendar_id);
      const { data: password } = await supabase.rpc("admin_get_calendar_view_password", { p_calendar_id: r.calendar_id });
      // Sin contraseña guardada el link ni abre (es obligatoria): no se ofrece.
      if (!password) continue;
      links.push({
        name: cal.name,
        url: `${SITE_URL}${cal.public_view_code ? `/c/${cal.public_view_code}` : `/calendario/${cal.public_view_token}`}`,
        password: password as string,
      });
    }
  }
  const lines = rows.map((r) => {
    const c = one<{ name: string | null; phone: string | null }>(r.crm_contacts);
    const cal = one<{ name: string | null }>(r.crm_calendar_config);
    const who = [str(c?.name) || "Sin nombre", str(c?.phone) ? `(${str(c?.phone)})` : ""].filter(Boolean).join(" ");
    return `• ${clock12(r.hour, r.minute ?? 0)} · ${who}${str(cal?.name) ? ` · ${str(cal?.name)}` : ""}`;
  });
  return {
    "agenda.fecha": new Intl.DateTimeFormat("es", { timeZone: tz, weekday: "long", day: "numeric", month: "long" }).format(new Date(now)),
    "agenda.total": String(rows.length),
    "agenda.citas_hoy": lines.length ? lines.join("\n") : "No hay citas para hoy.",
    "agenda.citas_hoy_detalle": agendaDetail(entries),
    "agenda.citas_hoy_whatsapp": agendaWhatsApp(entries),
    "agenda.resumen_whatsapp": agendaWhatsAppResumen(entries, links),
  };
}

// ─── Acciones ────────────────────────────────────────────────────────────────────────────────────

async function doPush(step: Extract<Step, { type: "push" }>, run: RunRow, vars: Vars): Promise<void> {
  const ids = new Set<string>();
  if (step.to.includes("superadmin")) { const a = await getAdminId(); if (a) ids.add(a); }
  if (step.to.includes("owner")) ids.add(run.user_id);
  if (step.to.includes("staff")) {
    const { data } = await supabase.from("crm_staff").select("staff_user_id").eq("owner_user_id", run.user_id).eq("status", "active");
    for (const s of data ?? []) if (s.staff_user_id) ids.add(s.staff_user_id as string);
  }
  if (!ids.size) throw new Error("La notificación push no tiene a quién enviarse");
  const res = await sendPushToUsers(supabase, [...ids], {
    title: (renderTemplate(step.title, vars) || "Aviso").slice(0, 100),
    body: renderTemplate(step.body, vars).slice(0, 180),
    url: renderTemplate(step.url ?? "", vars).trim() || "/crm",
  }, { source: "automation", automationId: run.automation_id, accountId: run.user_id });
  // Antes el resultado se ignoraba: si ningún dispositivo la recibía, no quedaba rastro.
  console.log(`[run-automations] ${run.automation_id}: push ${res.successCount}/${res.recipients}${res.errors.length ? ` · ${res.errors.join(" · ")}` : ""}`);
  if (res.recipients === 0) throw new Error("Push: no hay ningún dispositivo con las notificaciones activadas (Inicio › activar notificaciones)");
  if (res.successCount === 0) throw new Error(`Push: ningún dispositivo la recibió (${res.errors.join(" · ")})`.slice(0, 500));
}

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

// ─── Historial de Comunicaciones ─────────────────────────────────────────────────────────────────
// Cada SMS, correo y WhatsApp sin chat queda en crm_comm_messages y se ve en el hilo de la persona (sección
// Comunicaciones del superadmin), también lo que va al propio superadmin. Los push al superadmin los guarda push.ts.
// Si guardar falla, el envío sigue.

/** Solo dígitos con código de país; 10 dígitos = EE. UU./Canadá sin el 1 (igual que comm_phone_key en SQL). */
function commPhoneKey(raw: string): string | null {
  if (/[A-Za-z]/.test(raw)) return null; // BSUID de WhatsApp, no un teléfono
  const d = raw.replace(/\D/g, "");
  if (d.length === 10) return `1${d}`;
  return d.length >= 7 && d.length <= 15 ? d : null;
}

interface CommRow {
  channel: "sms" | "email" | "whatsapp"; phone?: string | null; email?: string | null; subject?: string | null;
  body: string; status: "sent" | "failed"; error?: string | null; provider_id?: string | null;
}

async function logComm(run: RunRow, row: CommRow): Promise<void> {
  try {
    const { error } = await supabase.from("crm_comm_messages").insert({
      ...row, direction: "out", source: "automation", account_id: run.user_id, contact_id: run.contact_id,
      automation_id: run.automation_id,
    });
    if (error) console.error("[run-automations] historial:", error.message);
  } catch (e) {
    console.error("[run-automations] historial:", e instanceof Error ? e.message : e);
  }
}

/** ¿El destino es el propio superadmin? (paso «Superadmin» o «Dueño» en la cuenta principal). */
async function goesToAdmin(to: string, run: RunRow): Promise<boolean> {
  if (to === "superadmin") return true;
  return to === "owner" && run.user_id === (await getAdminId());
}


function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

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

async function doEmail(step: Extract<Step, { type: "email" }>, run: RunRow, vars: Vars): Promise<void> {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) throw new Error("El servicio de email no está configurado");
  let to: string[] = [];
  if (step.to === "contact") to = [vars["contacto.email"] ?? ""];
  else if (step.to === "superadmin") { const a = await getAdminId(); to = [a ? str(await getUserEmail(a)) : ""]; }
  else if (step.to === "owner") to = [str(await getUserEmail(run.user_id))];
  else to = renderTemplate(step.address ?? "", vars).split(/[,;\s]+/);
  to = to.map((x) => x.trim()).filter((x) => EMAIL_RE.test(x));
  if (!to.length) throw new Error(step.to === "contact" ? "El contacto no tiene un correo válido" : "No hay un correo válido de destino");

  const brand = (vars["cuenta.nombre"] || "Acros Software").replace(/[<>"]/g, "").slice(0, 60);
  const from = `${brand} <${Deno.env.get("RESEND_FROM_EMAIL") ?? "noreply@acrosoftlabs.com"}>`;
  const subject = renderTemplate(step.subject, vars).slice(0, 200) || brand;
  const message = renderTemplate(step.body, vars);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, subject, html: emailHtml(message, brand) }),
  });
  const error = res.ok ? null : `Email ${res.status}: ${(await res.text()).slice(0, 200)}`;
  const out = res.ok ? await res.json().catch(() => ({})) : {};

  // El hilo es por teléfono: el correo se junta con los SMS, WhatsApp y push de esa persona (el del superadmin,
  // con el teléfono de su Mi Cuenta).
  const adminId = await getAdminId();
  const phone = step.to === "contact" ? commPhoneKey(vars["contacto.telefono"] ?? "")
    : (await goesToAdmin(step.to, run)) ? (adminId ? commPhoneKey(await getAccountPhone(adminId)) : null)
    : step.to === "owner" ? commPhoneKey(await getAccountPhone(run.user_id)) : null;
  for (const email of to) {
    await logComm(run, {
      channel: "email", phone, email: email.toLowerCase(), subject, body: message,
      status: error ? "failed" : "sent", error, provider_id: out?.id ?? null,
    });
  }
  if (error) throw new Error(error);
}

async function doWhatsApp(step: Extract<Step, { type: "whatsapp" }>, run: RunRow, vars: Vars): Promise<void> {
  // Las subcuentas no tienen WhatsApp propio: todo sale por el número del superadmin.
  const adminId = await getAdminId();
  if (!adminId) throw new Error("No se encontró al superadmin");
  const { data: cfg } = await supabase.from("crm_ai_agent_config").select("phone_number_id, access_token").eq("user_id", adminId).maybeSingle();
  if (!cfg?.phone_number_id || !cfg?.access_token) throw new Error("El WhatsApp del superadmin no está conectado");

  // «Otro número» admite varios, separados por coma: el mismo aviso sale a cada uno. Dueño y superadmin usan el
  // teléfono de su Ajustes › Mi Cuenta (en la cuenta principal, «Dueño» es el superadmin).
  let raws: string[];
  if (step.to === "contact") raws = [vars["contacto.telefono"] ?? ""];
  else if (step.to === "owner") raws = [await getAccountPhone(run.user_id)];
  else if (step.to === "superadmin") raws = [await getAccountPhone(adminId)];
  else raws = splitPhones(renderTemplate(step.phone ?? "", vars));
  if (!raws.some((r) => r.trim()) && (step.to === "owner" || step.to === "superadmin")) throw new Error("WhatsApp: falta el teléfono en Ajustes › Mi Cuenta");
  const phones = Array.from(new Set(raws.map((r) => normalizeWaIdentifier(r.trim())).filter((p) => isBsuid(p) || p.length >= 7)));
  if (!phones.length) throw new Error(step.to === "contact" ? "El contacto no tiene un teléfono válido" : "Número de WhatsApp inválido");

  // deno-lint-ignore no-explicit-any
  let message: any;
  let content: string;
  if (step.mode === "template") {
    const { data: tpl } = await supabase.from("crm_wa_templates").select("name, language, body_text, user_id, meta_status")
      .eq("id", step.template_id ?? "").maybeSingle();
    if (!tpl || tpl.user_id !== adminId || tpl.meta_status !== "APPROVED") throw new Error("La plantilla de WhatsApp no existe o no está aprobada");
    const params = fitWaTemplateParams(str(tpl.body_text), (step.template_vars ?? []).map((t) => waTemplateParam(renderTemplate(t, vars))));
    message = { type: "template", template: { name: tpl.name, language: { code: tpl.language } } };
    if (params.length) message.template.components = [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }];
    content = str(tpl.body_text).replace(/\{\{(\d+)\}\}/g, (_, n) => params[Number(n) - 1] ?? "") || `Plantilla ${tpl.name}`;
  } else {
    content = renderTemplate(step.text ?? "", vars);
    if (!content) throw new Error("El mensaje de WhatsApp quedó vacío");
    message = { type: "text", text: { body: content, preview_url: true } };
  }

  const failures: string[] = [];
  for (const phone of phones) {
    const res = await fetch(`${GRAPH}/${cfg.phone_number_id}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", ...recipientField(phone), ...message }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = out?.error?.error_data?.details ?? out?.error?.message ?? `Meta ${res.status}`;
      failures.push(phones.length > 1 ? `${phone}: ${msg}` : msg);
      // El intento fallido queda en el hilo de Comunicaciones de esa persona.
      if (!isBsuid(phone)) await logComm(run, { channel: "whatsapp", phone: commPhoneKey(phone), body: content, status: "failed", error: String(msg).slice(0, 300) });
      continue;
    }

    // Queda en el chat de Comunicaciones si ya hay conversación con ese número; si no, en el historial de la persona.
    const { data: conv } = await supabase.from("crm_wa_conversations").select("id").eq("user_id", adminId).eq("phone", phone).maybeSingle();
    if (conv?.id) {
      await supabase.from("crm_wa_messages").insert({
        conversation_id: conv.id, role: "assistant", content, origin: "automation",
        wa_message_id: out?.messages?.[0]?.id ?? null, delivery_status: "sent",
      });
      await supabase.from("crm_wa_conversations").update({ last_message_at: new Date().toISOString() }).eq("id", conv.id);
    } else if (!isBsuid(phone)) {
      await logComm(run, { channel: "whatsapp", phone: commPhoneKey(phone), body: content, status: "sent", provider_id: out?.messages?.[0]?.id ?? null });
    }
  }
  if (failures.length) {
    const hint = step.mode === "text" ? " (un texto libre solo llega si la persona escribió en las últimas 24 h)" : "";
    throw new Error(`WhatsApp: ${failures.join(" · ")}${hint}`.slice(0, 500));
  }
}

// Teléfono de Mi Cuenta del dueño de una cuenta (en la principal, el superadmin).
const getAccountPhone = (userId: string) => cached(`phone:${userId}`, async () => {
  const { data } = await supabase.from("crm_business_profile").select("contact_phone").eq("user_id", userId).maybeSingle();
  return str(data?.contact_phone);
});

// Solo a números +1, nunca a quien se dio de baja y, al contacto, solo si aceptó los SMS al agendar (ver
// SMS_TRIGGERS en automation-core: el número se usa solo para citas).
async function doSms(step: Extract<Step, { type: "sms" }>, run: RunRow, vars: Vars, contact: Record<string, unknown> | null): Promise<void> {
  if (!TWILIO_SID || !TWILIO_TOKEN) throw new Error("SMS: Twilio no está configurado (faltan TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN)");

  let raw = "";
  if (step.to === "contact") raw = vars["contacto.telefono"] ?? "";
  else if (step.to === "owner") raw = await getAccountPhone(run.user_id);
  else if (step.to === "superadmin") { const a = await getAdminId(); raw = a ? await getAccountPhone(a) : ""; }
  else raw = renderTemplate(step.phone ?? "", vars);
  if (!raw && (step.to === "owner" || step.to === "superadmin")) throw new Error("SMS: falta el teléfono en Ajustes › Mi Cuenta");
  const to = usPhoneE164(raw);

  // Al contacto, que no le corresponda un SMS es lo normal (número de fuera de EE. UU./Canadá o no aceptó los SMS
  // al agendar): el paso se salta sin marcar error. Los errores quedan para fallos de verdad.
  if (step.to === "contact") {
    const fields = (contact?.custom_fields ?? {}) as Record<string, unknown>;
    const consent = fields._sms_consent as { phone?: string } | undefined;
    const skip = !to ? "el número no es +1"
      : !consent ? "no aceptó recibir SMS al agendar"
      : consent.phone && usPhoneE164(consent.phone) !== to ? "su teléfono no es el que aceptó los SMS"
      : null;
    if (skip) { console.log(`[run-automations] ${run.automation_id}: SMS al contacto omitido (${skip})`); return; }
  }
  if (!to) throw new Error("SMS: el número no es de EE. UU. o Canadá (+1); el número toll-free solo entrega ahí");

  const log = (row: Omit<CommRow, "channel" | "phone">) => logComm(run, { channel: "sms", phone: commPhoneKey(to), ...row });

  const { data: rec } = await supabase.from("crm_sms_recipients").select("first_sent_at, opted_out_at").eq("phone", to).maybeSingle();
  if (rec?.opted_out_at) {
    const error = "SMS: el número se dio de baja (respondió STOP)";
    await log({ body: renderTemplate(step.text ?? "", vars), status: "failed", error });
    throw new Error(error);
  }

  const body = smsBody(renderTemplate(step.text ?? "", vars), !rec?.first_sent_at);
  if (!body) throw new Error("SMS: el mensaje quedó vacío");
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_SID}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${TWILIO_SID}:${TWILIO_TOKEN}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ To: to, From: TWILIO_FROM, Body: body }),
  });
  if (!res.ok) {
    const out = await res.json().catch(() => ({}));
    // 21610 = la persona respondió STOP: Twilio ya no le entrega nada. Queda registrado como baja.
    if (out?.code === 21610) {
      await supabase.from("crm_sms_recipients").upsert(
        { phone: to, opted_out_at: new Date().toISOString(), opt_out_source: "twilio_21610", updated_at: new Date().toISOString() },
        { onConflict: "phone" },
      );
      const error = "SMS: el número se dio de baja (respondió STOP)";
      await log({ body, status: "failed", error });
      throw new Error(error);
    }
    const error = `SMS: Twilio ${res.status}${out?.code ? ` (${out.code})` : ""}: ${String(out?.message ?? "").slice(0, 160)}`;
    await log({ body, status: "failed", error });
    throw new Error(error);
  }
  const sent = await res.json().catch(() => ({}));
  await log({ body, status: "sent", provider_id: sent?.sid ?? null });
  const now = new Date().toISOString();
  await supabase.from("crm_sms_recipients").upsert(
    { phone: to, first_sent_at: rec?.first_sent_at ?? now, last_sent_at: now, updated_at: now },
    { onConflict: "phone" },
  );
}

async function runAction(step: Step, run: RunRow, vars: Vars, contact: Record<string, unknown> | null): Promise<void> {
  if (step.type === "push") return doPush(step, run, vars);
  if (step.type === "email") return doEmail(step, run, vars);
  if (step.type === "whatsapp") return doWhatsApp(step, run, vars);
  if (step.type === "sms") return doSms(step, run, vars, contact);
}

// ─── Ejecuciones ─────────────────────────────────────────────────────────────────────────────────

const getAutomationStatus = (id: string) => cached(`auto:${id}`, async () => {
  const { data } = await supabase.from("crm_automations").select("status").eq("id", id).maybeSingle();
  return (data?.status as string | undefined) ?? null;
});

async function recordError(automationId: string, e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  console.error(`[run-automations] ${automationId}:`, msg);
  await supabase.rpc("automation_record_error", { p_automation: automationId, p_error: msg });
}

async function advanceRun(run: RunRow): Promise<void> {
  if (await isPaused(run.user_id) || (await getAutomationStatus(run.automation_id)) !== "active") {
    await supabase.from("crm_automation_runs").delete().eq("id", run.id);
    return;
  }
  const steps = Array.isArray(run.steps) ? run.steps : [];
  let path: StepPath | null = Array.isArray(run.cursor) && run.cursor.length ? run.cursor : [0];
  // Despertó de una espera: el cursor sigue sobre ella.
  if (run.status === "waiting") {
    // «Sin respuesta»: si el cliente escribió mientras tanto, el seguimiento ya no tiene sentido.
    if (await clientRepliedSince(run)) {
      await supabase.from("crm_automation_runs").delete().eq("id", run.id);
      return;
    }
    path = nextPath(steps, path);
  }

  const { vars, contact } = await buildVars(run);
  const tz = await accountTz(run.user_id);

  for (let guard = 0; path && guard < 200; guard++) {
    const step = stepAt(steps, path);
    if (!step) break;
    if (step.type === "wait") {
      const wake = waitUntil(step, Date.now(), tz);
      await supabase.from("crm_automation_runs")
        .update({ cursor: path, status: "waiting", wake_at: new Date(wake).toISOString(), locked_until: null })
        .eq("id", run.id);
      return;
    }
    if (step.type === "condition") {
      path = branchPath(steps, path, evaluateCondition(step, vars) ? "yes" : "no");
      continue;
    }
    try {
      await runAction(step, run, vars, contact);
    } catch (e) {
      await recordError(run.automation_id, e);
    }
    path = nextPath(steps, path);
  }
  await supabase.from("crm_automation_runs").delete().eq("id", run.id);
}

async function clientRepliedSince(run: RunRow): Promise<boolean> {
  const p = run.payload ?? {};
  if (p.event_type !== "wa_no_reply" || !p.conversation_id || !p.last_user_at) return false;
  const { data } = await supabase.from("crm_wa_messages").select("id")
    .eq("conversation_id", str(p.conversation_id)).eq("role", "user").gt("created_at", str(p.last_user_at)).limit(1);
  return (data ?? []).length > 0;
}

// ─── Eventos y disparos por tiempo ───────────────────────────────────────────────────────────────

async function processEvents(stats: Record<string, number>): Promise<void> {
  const { data, error } = await supabase.rpc("automation_claim_events", { p_limit: 100 });
  if (error) throw error;
  for (const ev of (data ?? []) as EventRow[]) {
    try {
      if (await isPaused(ev.user_id)) {
        await supabase.from("crm_automation_events").delete().eq("id", ev.id);
        continue;
      }
      const { data: autos, error: autosError } = await supabase.from("crm_automations")
        .select("id, user_id, status, triggers, activated_at")
        .eq("user_id", ev.user_id).eq("status", "active");
      if (autosError) throw autosError;
      const contactId = ev.contact_id ?? await findContactId(ev.user_id, ev.payload ?? {});
      for (const a of (autos ?? []) as Automation[]) {
        // Una sola ejecución por evento aunque coincidan varios disparadores de la misma automatización.
        if (!triggersOf(a).some((t) => triggerMatchesEvent(t, ev.type, ev.payload ?? {}))) continue;
        const { data: runId } = await supabase.rpc("automation_start_run", {
          p_automation: a.id, p_contact: contactId, p_payload: { ...(ev.payload ?? {}), event_type: ev.type },
        });
        if (runId) stats.started++;
      }
      await supabase.from("crm_automation_events").delete().eq("id", ev.id);
      stats.events++;
    } catch (e) {
      console.error("[run-automations] evento", ev.id, e);
    }
  }
}

async function processScheduled(stats: Record<string, number>): Promise<void> {
  const { data, error: listError } = await supabase.from("crm_automations")
    .select("id, user_id, status, triggers, activated_at").eq("status", "active");
  if (listError) throw listError;
  const now = Date.now();
  for (const a of (data ?? []) as Automation[]) {
    if (await isPaused(a.user_id)) continue;
    const since = a.activated_at ? Date.parse(a.activated_at) : now;
    for (const t of triggersOf(a).filter((x) => SCHEDULED.includes(x.type))) {
      const cfg = t.config ?? {};
      try {
        if (t.type === "schedule") {
          const slot = scheduleSlotDue(now, cfg, await accountTz(a.user_id), since);
          if (!slot) continue;
          const { data: runId } = await supabase.rpc("automation_fire_once", {
            p_automation: a.id, p_key: `${t.id}:horario:${slot.key}`, p_contact: null,
            p_payload: { event_type: t.type, scheduled_at: new Date(slot.at).toISOString() },
          });
          if (runId) stats.scheduled++;
          continue;
        }
        if (t.type === "wa_no_reply") {
          await fireNoReply(a, t, since, stats);
          continue;
        }
        if (t.type === "appointment_before" && cfg.quiet_before) {
          await fireBeforeAvoidingNight(a, t, since, now, stats);
          continue;
        }
        const { data: due, error } = await supabase.rpc("automation_due_appointments", {
          p_user: a.user_id, p_calendar: cfg.calendar_id || null,
          p_offset_minutes: appointmentOffsetMinutes(t.type, cfg), p_since: new Date(since).toISOString(),
        });
        if (error) throw error;
        for (const appt of (due ?? []) as { appointment_id: string; contact_id: string | null; calendar_id: string | null; starts_at: string }[]) {
          // La clave lleva el disparador y la hora de la cita: si se reprograma, el aviso vuelve a salir para la nueva hora.
          const { data: runId } = await supabase.rpc("automation_fire_once", {
            p_automation: a.id, p_key: `${t.id}:${appt.appointment_id}@${Date.parse(appt.starts_at)}`, p_contact: appt.contact_id,
            p_payload: { event_type: t.type, appointment_id: appt.appointment_id, calendar_id: appt.calendar_id },
          });
          if (runId) stats.scheduled++;
        }
      } catch (e) {
        await recordError(a.id, e);
      }
    }
  }
}

/**
 * «Antes de la cita» con «evitar la madrugada»: la hora de envío de cada cita la calcula appointmentSendAt (puede caer
 * la noche anterior), así que se revisan las citas que empiezan desde ahora hasta el desfase más un día. Misma gracia de
 * 30 minutos y misma clave que el disparo normal (una vez por cita y hora).
 */
async function fireBeforeAvoidingNight(a: Automation, t: Trigger, since: number, now: number, stats: Record<string, number>): Promise<void> {
  const cfg = t.config ?? {};
  const tz = await accountTz(a.user_id);
  const offsetMs = -appointmentOffsetMinutes(t.type, cfg) * 60_000;
  const { data: rows, error } = await supabase.rpc("automation_upcoming_appointments", {
    p_user: a.user_id, p_calendar: cfg.calendar_id || null,
    p_from: new Date(now - 30 * 60_000).toISOString(), p_to: new Date(now + offsetMs + UNIT_MS.days + 60 * 60_000).toISOString(),
  });
  if (error) throw error;
  const floor = Math.max(since, now - 30 * 60_000);
  for (const appt of (rows ?? []) as { appointment_id: string; contact_id: string | null; calendar_id: string | null; starts_at: string; created_at: string | null }[]) {
    const startMs = Date.parse(appt.starts_at);
    const sendAt = appointmentSendAt(startMs, t.type, cfg, tz, appt.created_at ? Date.parse(appt.created_at) : null);
    if (sendAt > now || sendAt <= floor || sendAt > startMs) continue;
    const { data: runId } = await supabase.rpc("automation_fire_once", {
      p_automation: a.id, p_key: `${t.id}:${appt.appointment_id}@${startMs}`, p_contact: appt.contact_id,
      p_payload: { event_type: t.type, appointment_id: appt.appointment_id, calendar_id: appt.calendar_id },
    });
    if (runId) stats.scheduled++;
  }
}

/** «Sin respuesta»: conversaciones del WhatsApp del superadmin cuyo cliente lleva el tiempo elegido sin escribir. */
async function fireNoReply(a: Automation, t: Trigger, since: number, stats: Record<string, number>): Promise<void> {
  const minutes = noReplyMinutes(t.config ?? {});
  if (minutes <= 0) return;
  // El WhatsApp es del superadmin: las subcuentas no tienen conversaciones propias.
  const adminId = await getAdminId();
  if (!adminId || a.user_id !== adminId) return;
  const { data: due, error } = await supabase.rpc("automation_due_no_reply", {
    p_user: adminId, p_offset_minutes: minutes, p_since: new Date(since).toISOString(),
  });
  if (error) throw error;
  for (const c of (due ?? []) as {
    conversation_id: string; contact_id: string | null; phone: string; contact_name: string | null;
    mode: string | null; last_user_at: string; last_text: string | null;
  }[]) {
    const phoneLabel = isBsuid(c.phone) ? "Usuario de WhatsApp" : c.phone;
    // Una vez por conversación: si el cliente responde y vuelve a callarse, no se le insiste.
    const { data: runId } = await supabase.rpc("automation_fire_once", {
      p_automation: a.id, p_key: `${t.id}:${c.conversation_id}`, p_contact: c.contact_id,
      p_payload: {
        event_type: t.type, conversation_id: c.conversation_id, last_user_at: c.last_user_at,
        contact_phone: c.phone, contact_name: c.contact_name,
        mensaje_texto: str(c.last_text).slice(0, 300),
        icono_modo: c.mode === "AI" || c.mode === "FLOW" ? "🤖" : "🧑",
        remitente: c.contact_name ? `${c.contact_name} (${phoneLabel})` : phoneLabel,
      },
    });
    if (runId) stats.scheduled++;
  }
}

async function processRuns(stats: Record<string, number>): Promise<number> {
  const { data, error } = await supabase.rpc("automation_claim_runs", { p_limit: 50 });
  if (error) throw error;
  const runs = (data ?? []) as RunRow[];
  for (const run of runs) {
    try {
      await advanceRun(run);
      stats.runs++;
    } catch (e) {
      console.error("[run-automations] ejecución", run.id, e);
    }
  }
  return runs.length;
}

Deno.serve(async (req) => {
  const unauthorized = requireInternal(req);
  if (unauthorized) return unauthorized;
  memo.clear();
  const started = Date.now();
  const stats = { events: 0, started: 0, scheduled: 0, runs: 0 };
  try {
    await processEvents(stats);
    await processScheduled(stats);
    for (let i = 0; i < 10 && Date.now() - started < TIME_BUDGET_MS; i++) {
      if ((await processRuns(stats)) === 0) break;
    }
    return json(stats);
  } catch (e) {
    console.error("[run-automations]", e);
    return json({ error: e instanceof Error ? e.message : String(e), ...stats }, 500);
  }
});
