// Textos e íconos del editor de Automatizaciones.
import {
  Bell, Mail, MessageCircle, MessageSquare, Clock, GitBranch, Zap,
  ClipboardList, CalendarDays, Users, DollarSign, Repeat,
} from "lucide-react";
import WhatsAppIcon from "@/components/shared/WhatsAppIcon";
import {
  CONDITION_OPS, VARIABLES, WEEKDAYS, triggerDef, variablesFor,
  type Step, type Trigger, type TriggerGroup, type VarDef, type VarGroup,
} from "../../../../supabase/functions/_shared/automation-core";

export const STEP_META: Record<Step["type"], { label: string; icon: React.ElementType; tone: string }> = {
  push: { label: "Notificación push", icon: Bell, tone: "bg-violet-500/10 text-violet-600 dark:text-violet-400" },
  email: { label: "Enviar email", icon: Mail, tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  whatsapp: { label: "Enviar WhatsApp", icon: MessageCircle, tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  sms: { label: "Enviar SMS", icon: MessageSquare, tone: "bg-teal-500/10 text-teal-600 dark:text-teal-400" },
  wait: { label: "Esperar", icon: Clock, tone: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  condition: { label: "Condición Si / No", icon: GitBranch, tone: "bg-orange-500/10 text-orange-600 dark:text-orange-400" },
};

export const TRIGGER_ICON = Zap;

export const GROUP_ICON: Record<TriggerGroup, React.ElementType> = {
  Formularios: ClipboardList,
  Calendario: CalendarDays,
  Contactos: Users,
  Ventas: DollarSign,
  "WhatsApp IA": WhatsAppIcon,
  SMS: MessageSquare,
  Programado: Repeat,
};

export const VAR_GROUP_LABEL: Record<VarGroup, string> = {
  contacto: "Contacto",
  formulario: "Formulario",
  cita: "Cita",
  venta: "Venta",
  mensaje: "Mensaje recibido",
  aviso: "Aviso del agente IA",
  etiqueta: "Etiqueta",
  agenda: "Agenda del día",
  cuenta: "Cuenta",
};

const UNIT_LABEL = { minutes: ["minuto", "minutos"], hours: ["hora", "horas"], days: ["día", "días"] } as const;

export const unitText = (amount: number, unit: keyof typeof UNIT_LABEL) =>
  `${amount} ${UNIT_LABEL[unit][amount === 1 ? 0 : 1]}`;

export const daysText = (days: number[] | undefined) =>
  !days || !days.length || days.length === 7 ? "todos los días" : [...days].sort().map((d) => WEEKDAYS[d]).join(", ");

export interface LabelCtx {
  forms: { id: string; name: string }[];
  calendars: { id: string; name: string }[];
  templates: { id: string; name: string }[];
}

export const monthDaysText = (days: number[] | undefined) =>
  !days || !days.length ? "sin día elegido" : `el día ${[...days].sort((a, b) => a - b).join(", ")} de cada mes`;

export function triggerSummary(trigger: Trigger, ctx: LabelCtx): string {
  const { type } = trigger;
  const cfg = trigger.config ?? {};
  const calendar = cfg.calendar_id ? ctx.calendars.find((c) => c.id === cfg.calendar_id)?.name ?? "un calendario" : "cualquier calendario";
  switch (type) {
    case "form_submitted":
      return cfg.form_id ? ctx.forms.find((f) => f.id === cfg.form_id)?.name ?? "Un formulario" : "Cualquier formulario";
    case "appointment_booked":
    case "appointment_rescheduled":
    case "appointment_cancelled":
      return `En ${calendar}`;
    case "appointment_before":
    case "appointment_after":
      return `${unitText(Number(cfg.offset_amount ?? 0), cfg.offset_unit ?? "hours")} ${type === "appointment_before" ? "antes" : "después"} · ${calendar}`;
    case "schedule": {
      const time = cfg.time || "06:00";
      const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
      if (cfg.repeat === "weekly") return cap(`${daysText(cfg.days)} a las ${time}`);
      if (cfg.repeat === "monthly") return cap(`${monthDaysText(cfg.month_days)} a las ${time}`);
      return `Todos los días a las ${time}`;
    }
    case "wa_no_reply":
      return `${unitText(Number(cfg.offset_amount ?? 0), cfg.offset_unit ?? "hours")} sin escribir`;
    case "contact_tag_added":
      return cfg.tag ? `Etiqueta «${cfg.tag}»` : "Cualquier etiqueta";
    default:
      return triggerDef(type)?.description ?? "";
  }
}

const varLabel = (key: string) =>
  VARIABLES.find((v) => v.key === key)?.label ?? (key.startsWith("respuesta.") ? `Respuesta «${key.slice(10)}»` : key);

export function stepSummary(step: Step, ctx: LabelCtx): string {
  switch (step.type) {
    case "push": {
      const who = step.to.map((t) => (t === "superadmin" ? "Superadmin" : t === "owner" ? "Dueño" : "Staff")).join(", ");
      return `${who || "Sin destinatario"} · ${step.title || "Sin título"}`;
    }
    case "email": {
      const who = step.to === "contact" ? "Contacto" : step.to === "superadmin" ? "Superadmin" : step.to === "owner" ? "Dueño" : step.address || "Otro correo";
      return `${who} · ${step.subject || "Sin asunto"}`;
    }
    case "whatsapp": {
      const who = step.to === "contact" ? "Contacto" : step.to === "owner" ? "Dueño" : step.to === "superadmin" ? "Superadmin" : step.phone || "Otro número";
      if (step.mode === "template") return `${who} · Plantilla ${ctx.templates.find((t) => t.id === step.template_id)?.name ?? "sin elegir"}`;
      return `${who} · ${step.text || "Sin mensaje"}`;
    }
    case "sms":
      return `${step.to === "contact" ? "Contacto" : step.to === "owner" ? "Dueño" : step.to === "superadmin" ? "Superadmin" : step.phone || "Otro número"} · ${step.text || "Sin mensaje"}`;
    case "wait":
      if (step.mode === "duration") return `Esperar ${unitText(step.amount, step.unit)}`;
      if (step.mode === "until_month_day") return `Esperar hasta las ${step.time}, ${monthDaysText(step.month_days)}`;
      return `Esperar hasta las ${step.time} (${daysText(step.days)})`;
    case "condition": {
      if (!step.rules.length) return "Sin reglas";
      const r = step.rules[0];
      const op = CONDITION_OPS.find((o) => o.value === r.op);
      const first = `${varLabel(r.field)} ${op?.label ?? r.op}${op?.needsValue ? ` «${r.value ?? ""}»` : ""}`;
      return step.rules.length > 1 ? `${first} ${step.match === "all" ? "y" : "o"} ${step.rules.length - 1} más` : first;
    }
  }
}

/** Variables de los textos: las de todos los disparadores + cada respuesta de los formularios elegidos. */
export function availableVars(triggers: Trigger[], forms: { id: string; fields: unknown }[]): VarDef[] {
  const out: VarDef[] = variablesFor(triggers.map((t) => t.type));
  const seen = new Set(out.map((v) => v.key));
  for (const t of triggers) {
    if (t.type !== "form_submitted" || !t.config?.form_id) continue;
    const form = forms.find((f) => f.id === t.config.form_id);
    const fields = Array.isArray(form?.fields) ? (form!.fields as { label?: string; type?: string }[]) : [];
    for (const f of fields) {
      if (!f.label || f.type === "heading" || seen.has(`respuesta.${f.label}`)) continue;
      seen.add(`respuesta.${f.label}`);
      out.push({ key: `respuesta.${f.label}`, label: f.label, group: "formulario" as VarGroup });
    }
  }
  return out;
}
