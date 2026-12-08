/**
 * Respuestas del formulario de una cita y el texto que se copia desde la ficha de la cita.
 *
 * Lo usan la reserva (crm-calendar-book), la vista pública de solo lectura (calendar-public-view) y el CRM
 * (src/components/crm), por eso este archivo NO importa nada: tiene que funcionar igual en Deno y en el navegador.
 */

export interface FormAnswer { label: string; value: string }

export interface AnswerContact {
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  custom_fields?: unknown;
}

const MAX_ANSWERS = 60;
const MAX_VALUE = 1000;

function asText(raw: unknown): string {
  if (raw === undefined || raw === null) return "";
  if (typeof raw === "boolean") return raw ? "Sí" : "No";
  if (Array.isArray(raw)) return raw.map(asText).filter(Boolean).join(", ");
  if (typeof raw === "object") return "";
  return String(raw).trim().slice(0, MAX_VALUE);
}

/** Une los campos del formulario (en su orden) con lo que la persona llenó. Los campos vacíos no salen. */
export function buildFormAnswers(fields: unknown, data: unknown): FormAnswer[] {
  if (!Array.isArray(fields) || !data || typeof data !== "object") return [];
  const values = data as Record<string, unknown>;
  const out: FormAnswer[] = [];
  for (const field of fields as { id?: unknown; label?: unknown }[]) {
    if (typeof field?.id !== "string") continue;
    const value = asText(values[field.id]);
    const label = asText(field.label);
    if (value && label) out.push({ label, value });
    if (out.length >= MAX_ANSWERS) break;
  }
  return out;
}

/**
 * Respuestas de una cita. Primero la copia guardada en la propia cita; las citas anteriores a esa copia (o creadas
 * a mano / por la IA) se reconstruyen desde la ficha del contacto.
 */
export function appointmentAnswers(o: {
  stored: unknown;
  contact: AnswerContact | null | undefined;
  formId: string | null | undefined;
  fields: unknown;
}): FormAnswer[] {
  if (Array.isArray(o.stored)) {
    const saved = (o.stored as FormAnswer[])
      .map((a) => ({ label: asText(a?.label), value: asText(a?.value) }))
      .filter((a) => a.label && a.value);
    if (saved.length) return saved;
  }
  const c = o.contact;
  if (!c) return [];
  const byForm = (c.custom_fields as Record<string, unknown> | null | undefined)?.[o.formId ?? "booking"];
  const fromForm = buildFormAnswers(o.fields, byForm);
  if (fromForm.length) return fromForm;
  return [
    { label: "Nombre", value: asText(c.name) },
    { label: "Teléfono", value: asText(c.phone) },
    { label: "Email", value: asText(c.email) },
    { label: "Empresa", value: asText(c.company) },
  ].filter((a) => a.value);
}

/** El texto listo para pegar: lo que llenó la persona y cuándo es la cita (en la hora del calendario). */
export function buildAppointmentText(o: {
  answers: FormAnswer[];
  date: string; // YYYY-MM-DD
  hour: number;
  minute: number;
  lang?: string | null;
}): string {
  const en = o.lang === "en";
  const [y, m, d] = o.date.split("-").map(Number);
  // Fecha y hora son «de pared» del calendario: se formatean en UTC para que no se corran con la zona de quien mira.
  const when = new Date(Date.UTC(y, m - 1, d, o.hour, o.minute));
  const locale = en ? "en-US" : "es";
  const day = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(when);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", hour: "numeric", minute: "2-digit" }).format(when);
  return [
    ...o.answers.map((a) => `${a.label}: ${a.value}`),
    "",
    `${en ? "Date" : "Fecha"}: ${day}`,
    `${en ? "Time" : "Hora"}: ${time}`,
  ].join("\n").trim();
}
