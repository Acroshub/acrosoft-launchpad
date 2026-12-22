/**
 * Automatizaciones con las que nace una cuenta SaaS (las mismas que se armaron a mano en Geo tree service):
 *   1. Aviso de nueva cita: push al superadmin, SMS de confirmación al contacto y WhatsApp al dueño de la cuenta.
 *   2. Recordatorio SMS al contacto 4 h antes de la cita; si eso cae antes de las 8:00, a las 20:00 del día anterior.
 *   3. Resumen de las citas del día a las 6 am (zona de Mi Negocio): email al superadmin y WhatsApp al dueño, solo si
 *      ese día hay citas.
 *   4. SMS al contacto cuando su cita se reprograma.
 *   5. SMS al contacto cuando su cita se cancela (o el asistente del dueño la borra).
 * Los WhatsApp usan las plantillas aprobadas del superadmin; si una no existe o no está aprobada, ese paso no se crea.
 * Los SMS dicen «Free Estimate for Tree Services» solo si el negocio es de árboles; si no, «Free Estimate».
 */
import type { Step, Trigger } from "./automation-core.ts";

// deno-lint-ignore no-explicit-any
type Supabase = any;

export const NEW_APPOINTMENT_TEMPLATE = "nuevo_estimado_confirmado";
export const DAILY_AGENDA_TEMPLATE = "recordatorio_citas_de_hoy";

export const SMS_REMINDER_NAME = "Recordatorio SMS 4 horas antes del estimado";
export const SMS_RESCHEDULED_NAME = "SMS al contacto: cita reprogramada";
export const SMS_CANCELLED_NAME = "SMS al contacto: cita cancelada";

export type SaasAutomation = { name: string; triggers: Trigger[]; steps: Step[] };

/** ¿El negocio es de árboles? Por su nombre o por los servicios que puso en el onboarding. */
export function isTreeBusiness(businessName: string, services: string[] = []): boolean {
  return /\btrees?\b|[áa]rbol/i.test([businessName, ...services].join(" "));
}

export function saasDefaultAutomations(
  { businessName, services = [], templates = {} }:
    { businessName: string; services?: string[]; templates?: { newAppointment?: string; dailyAgenda?: string } },
): SaasAutomation[] {
  const estimate = isTreeBusiness(businessName, services) ? "Free Estimate for Tree Services" : "Free Estimate";
  const contactLine = "If you need to contact our team, you can do so at the following number: {{cuenta.telefono}}";

  const newAppointment: Step[] = [
    {
      id: "s1", type: "push", to: ["superadmin"], url: "{{cita.enlace}}",
      title: "📅 Nueva cita · {{cuenta.nombre}}",
      body: "{{contacto.nombre}}\n{{contacto.telefono}}\n{{cita.fecha_hora}}",
    },
    {
      id: "s2", type: "sms", to: "contact",
      text: `Hi {{contacto.nombre}}, Your ${estimate} with {{cuenta.nombre}} is scheduled for {{cita.fecha_hora_en}}.\n\n${contactLine}`,
    },
  ];
  if (templates.newAppointment) {
    newAppointment.push({
      id: "s3", type: "whatsapp", to: "owner", mode: "template", template_id: templates.newAppointment,
      template_vars: ["{{contacto.nombre}}", "{{contacto.telefono}}", "{{cita.direccion}}", "{{cita.codigo_postal}}", "{{cita.fecha_hora}}"],
    });
  }

  const daily: Step[] = [
    {
      id: "s1", type: "email", to: "superadmin",
      subject: "{{cuenta.nombre}} - Recordatorios · citas de hoy {{agenda.fecha}}",
      body: "RECORDATORIOS CITAS DE HOY {{agenda.fecha}}:\n\n{{agenda.citas_hoy_detalle}}",
    },
  ];
  if (templates.dailyAgenda) {
    daily.push({
      id: "s2", type: "whatsapp", to: "owner", mode: "template", template_id: templates.dailyAgenda,
      // Resumen corto + link del calendario público con su contraseña (si el calendario no tiene link, sale la lista).
      template_vars: ["{{agenda.fecha}}", "{{agenda.resumen_whatsapp}}"],
    });
  }

  return [
    {
      name: "Aviso de nueva cita al superadmin",
      triggers: [{ id: "t1", type: "appointment_booked", config: {} }],
      steps: newAppointment,
    },
    {
      name: SMS_REMINDER_NAME,
      triggers: [{
        id: "t1", type: "appointment_before",
        config: { offset_amount: 4, offset_unit: "hours", quiet_before: "08:00", quiet_send_at: "20:00" },
      }],
      steps: [{
        id: "s1", type: "sms", to: "contact",
        text: `Hi {{contacto.nombre}}, we want to remind you that your ${estimate} with {{cuenta.nombre}} is scheduled for {{cita.dia_en}}, {{cita.fecha_hora_en}}.\n\n${contactLine}`,
      }],
    },
    {
      name: SMS_RESCHEDULED_NAME,
      triggers: [{ id: "t1", type: "appointment_rescheduled", config: {} }],
      steps: [{
        id: "s1", type: "sms", to: "contact",
        text: `Hi {{contacto.nombre}}, your ${estimate} with {{cuenta.nombre}} has been rescheduled to {{cita.fecha_hora_en}}.\n\n${contactLine}`,
      }],
    },
    {
      name: SMS_CANCELLED_NAME,
      triggers: [{ id: "t1", type: "appointment_cancelled", config: {} }],
      steps: [{
        id: "s1", type: "sms", to: "contact",
        text: `Hi {{contacto.nombre}}, your ${estimate} with {{cuenta.nombre}} scheduled for {{cita.fecha_hora_en}} has been cancelled.\n\n${contactLine}`,
      }],
    },
    {
      name: "Recordatorio diario de citas (6 am)",
      triggers: [{ id: "t1", type: "schedule", config: { repeat: "daily", time: "06:00" } }],
      // Sin citas ese día no se manda nada.
      steps: [{
        id: "c1", type: "condition", match: "all",
        rules: [{ field: "agenda.total", op: "gt", value: "0" }],
        yes: daily, no: [],
      }],
    },
  ];
}

/**
 * Crea las automatizaciones de una cuenta SaaS nueva, ya activas. No duplica: se salta las que ya existen con el mismo
 * nombre (un intento anterior pudo dejarlas creadas). Devuelve cuántas creó.
 */
export async function createSaasAutomations(
  supabase: Supabase,
  { userId, adminUserId, businessName, services }:
    { userId: string; adminUserId: string; businessName: string; services?: string[] },
): Promise<number> {
  const { data: tpls, error: tplErr } = await supabase
    .from("crm_wa_templates").select("id, name")
    .eq("user_id", adminUserId).eq("meta_status", "APPROVED")
    .in("name", [NEW_APPOINTMENT_TEMPLATE, DAILY_AGENDA_TEMPLATE]);
  if (tplErr) throw tplErr;
  const byName = new Map(((tpls ?? []) as { id: string; name: string }[]).map((t) => [t.name, t.id]));

  const { data: existing, error: existingErr } = await supabase.from("crm_automations").select("name").eq("user_id", userId);
  if (existingErr) throw existingErr;
  const taken = new Set(((existing ?? []) as { name: string }[]).map((a) => a.name));

  const now = new Date().toISOString();
  const rows = saasDefaultAutomations({
    businessName,
    services,
    templates: { newAppointment: byName.get(NEW_APPOINTMENT_TEMPLATE), dailyAgenda: byName.get(DAILY_AGENDA_TEMPLATE) },
  })
    .filter((a) => !taken.has(a.name))
    // activated_at = ahora: el Horario no dispara por las 6 am que ya pasaron.
    .map((a) => ({ user_id: userId, name: a.name, status: "active", triggers: a.triggers, steps: a.steps, activated_at: now }));
  if (!rows.length) return 0;

  const { error } = await supabase.from("crm_automations").insert(rows);
  if (error) throw error;
  return rows.length;
}
