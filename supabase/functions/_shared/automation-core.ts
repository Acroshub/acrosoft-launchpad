/**
 * Núcleo de las Automatizaciones (sección Comunicaciones del CRM).
 *
 * Lo usan el motor (Edge Function run-automations) y el editor del CRM (src/components/crm/automations),
 * por eso este archivo NO importa nada: tiene que funcionar igual en Deno y en el navegador.
 *
 * Una automatización = uno o varios disparadores (basta con que ocurra cualquiera) + una lista de pasos. Los pasos
 * son esperas, condiciones (con ramas Sí / No que no se vuelven a unir, como en GoHighLevel) y acciones de comunicación.
 */

// ─── Disparadores ────────────────────────────────────────────────────────────────────────────────

export type TriggerType =
  | "form_submitted"
  | "appointment_booked"
  | "appointment_rescheduled"
  | "appointment_cancelled"
  | "appointment_before"
  | "appointment_after"
  | "schedule"
  | "contact_created"
  | "contact_tag_added"
  | "sale_created"
  | "wa_message_received"
  | "sms_received"
  | "wa_no_reply"
  | "wa_human_handoff"
  | "wa_payment_received"
  | "wa_purchase_intent"
  | "wa_sale_registered"
  | "wa_sale_failed"
  | "wa_delivery_failed";

export interface TriggerConfig {
  /** form_submitted: un formulario concreto (vacío = cualquiera). */
  form_id?: string | null;
  /** Disparadores de citas: un calendario concreto (vacío = cualquiera). */
  calendar_id?: string | null;
  /** appointment_before / appointment_after: cuánto antes o después de la cita.
   *  wa_no_reply: cuánto tiempo lleva el cliente sin escribir. */
  offset_amount?: number;
  offset_unit?: "minutes" | "hours" | "days";
  /** appointment_before: evitar la madrugada. Si el envío cae antes de `quiet_before` («HH:MM», hora de la cuenta),
   *  sale a las `quiet_send_at` del día anterior (ver appointmentSendAt). Sin `quiet_before`, sale a su hora. */
  quiet_before?: string | null;
  quiet_send_at?: string | null;
  /** contact_tag_added: una etiqueta concreta (vacío = cualquiera). */
  tag?: string | null;
  /** schedule: cada día, ciertos días de la semana (0 = domingo … 6 = sábado) o del mes (1-31), a una hora «HH:MM»
   *  de la zona horaria de la cuenta (Mi Negocio). */
  repeat?: "daily" | "weekly" | "monthly";
  days?: number[];
  month_days?: number[];
  time?: string;
}

/** Un disparador de la automatización. `id` lo distingue de otro del mismo tipo (p. ej. dos formularios). */
export interface Trigger {
  id: string;
  type: TriggerType;
  config: TriggerConfig;
}

export type TriggerGroup = "Formularios" | "Calendario" | "Contactos" | "Ventas" | "WhatsApp IA" | "SMS" | "Programado";

export interface TriggerDef {
  type: TriggerType;
  group: TriggerGroup;
  label: string;
  description: string;
  /** Grupos de variables disponibles en los textos de esta automatización. */
  vars: VarGroup[];
  /** Solo existe en la cuenta principal (las subcuentas no tienen WhatsApp IA ni Ventas). */
  mainOnly?: boolean;
  /** Lo dispara el motor por tiempo (no un evento). */
  scheduled?: boolean;
}

export const TRIGGERS: TriggerDef[] = [
  { type: "form_submitted", group: "Formularios", label: "Formulario enviado", description: "Alguien completa un formulario.", vars: ["contacto", "formulario", "cuenta"] },
  { type: "appointment_booked", group: "Calendario", label: "Cita agendada", description: "Se agenda una cita (web, agente IA o desde el CRM).", vars: ["contacto", "cita", "cuenta"] },
  { type: "appointment_rescheduled", group: "Calendario", label: "Cita reprogramada", description: "Cambia la fecha u hora de una cita.", vars: ["contacto", "cita", "cuenta"] },
  { type: "appointment_cancelled", group: "Calendario", label: "Cita cancelada", description: "Una cita pasa a cancelada.", vars: ["contacto", "cita", "cuenta"] },
  { type: "appointment_before", group: "Calendario", label: "Antes de la cita", description: "Un tiempo antes de que empiece cada cita.", vars: ["contacto", "cita", "cuenta"], scheduled: true },
  { type: "appointment_after", group: "Calendario", label: "Después de la cita", description: "Un tiempo después de que empiece cada cita.", vars: ["contacto", "cita", "cuenta"], scheduled: true },
  { type: "schedule", group: "Programado", label: "Horario", description: "Arranca sola cada día, ciertos días de la semana o del mes, a una hora.", vars: ["agenda", "cuenta"], scheduled: true },
  { type: "contact_created", group: "Contactos", label: "Contacto creado", description: "Entra un contacto nuevo.", vars: ["contacto", "cuenta"] },
  { type: "contact_tag_added", group: "Contactos", label: "Etiqueta añadida", description: "Un contacto recibe una etiqueta.", vars: ["contacto", "etiqueta", "cuenta"] },
  { type: "sale_created", group: "Ventas", label: "Venta registrada", description: "Se registra una venta.", vars: ["contacto", "venta", "cuenta"], mainOnly: true },
  { type: "wa_message_received", group: "WhatsApp IA", label: "Mensaje recibido", description: "Un cliente escribe por WhatsApp.", vars: ["contacto", "mensaje", "cuenta"], mainOnly: true },
  { type: "wa_no_reply", group: "WhatsApp IA", label: "Sin respuesta", description: "El cliente lleva un tiempo sin escribir por WhatsApp.", vars: ["contacto", "mensaje", "cuenta"], mainOnly: true, scheduled: true },
  { type: "wa_human_handoff", group: "WhatsApp IA", label: "Chat pasa a humano", description: "El agente deja la conversación a una persona.", vars: ["contacto", "aviso", "cuenta"], mainOnly: true },
  { type: "wa_purchase_intent", group: "WhatsApp IA", label: "Cliente quiere comprar", description: "Quiere pagar y no hay métodos de pago configurados.", vars: ["contacto", "aviso", "cuenta"], mainOnly: true },
  { type: "wa_payment_received", group: "WhatsApp IA", label: "Comprobante recibido", description: "El cliente envía un comprobante de pago.", vars: ["contacto", "aviso", "cuenta"], mainOnly: true },
  { type: "wa_sale_registered", group: "WhatsApp IA", label: "Venta del agente IA", description: "El agente registra una venta (confirmada o por revisar).", vars: ["contacto", "aviso", "cuenta"], mainOnly: true },
  { type: "wa_sale_failed", group: "WhatsApp IA", label: "Venta no registrada", description: "El cliente pagó pero la venta no se pudo guardar.", vars: ["contacto", "aviso", "cuenta"], mainOnly: true },
  { type: "wa_delivery_failed", group: "WhatsApp IA", label: "Entrega fallida", description: "Un archivo o entregable no le llegó al cliente.", vars: ["contacto", "aviso", "cuenta"], mainOnly: true },
  { type: "sms_received", group: "SMS", label: "SMS recibido", description: "Alguien responde por SMS al número de Acros Software.", vars: ["contacto", "mensaje", "cuenta"], mainOnly: true },
];

export const TRIGGER_GROUPS: TriggerGroup[] = ["Formularios", "Calendario", "Contactos", "Ventas", "WhatsApp IA", "SMS", "Programado"];

export const triggerDef = (t: TriggerType | string | null | undefined): TriggerDef | undefined =>
  TRIGGERS.find((x) => x.type === t);

/** Ajustes con los que nace un disparador nuevo. */
export function defaultTriggerConfig(t: TriggerType): TriggerConfig {
  if (t === "appointment_before") return { offset_amount: 24, offset_unit: "hours" };
  if (t === "appointment_after") return { offset_amount: 1, offset_unit: "hours" };
  if (t === "schedule") return { repeat: "daily", time: "06:00", days: [1, 2, 3, 4, 5], month_days: [1] };
  if (t === "wa_no_reply") return { offset_amount: 6, offset_unit: "hours" };
  return {};
}

const normText = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** ¿Este disparador se cumple con el evento? (mismo tipo y, si tiene filtro, el mismo formulario / calendario / etiqueta). */
export function triggerMatchesEvent(t: Trigger, type: string, payload: Record<string, unknown>): boolean {
  if (t.type !== type) return false;
  const cfg = t.config ?? {};
  switch (t.type) {
    case "form_submitted": return !cfg.form_id || cfg.form_id === payload.form_id;
    case "appointment_booked":
    case "appointment_rescheduled":
    case "appointment_cancelled": return !cfg.calendar_id || cfg.calendar_id === payload.calendar_id;
    case "contact_tag_added": return !normText(cfg.tag) || normText(cfg.tag) === normText(payload.tag);
    default: return true;
  }
}

// ─── Variables ───────────────────────────────────────────────────────────────────────────────────

export type VarGroup = "contacto" | "formulario" | "cita" | "venta" | "mensaje" | "aviso" | "etiqueta" | "agenda" | "cuenta";

export interface VarDef { key: string; label: string; group: VarGroup }

export const VARIABLES: VarDef[] = [
  { key: "contacto.nombre", label: "Nombre del contacto", group: "contacto" },
  { key: "contacto.telefono", label: "Teléfono", group: "contacto" },
  { key: "contacto.email", label: "Correo", group: "contacto" },
  { key: "contacto.empresa", label: "Empresa / negocio", group: "contacto" },
  { key: "contacto.etiquetas", label: "Etiquetas", group: "contacto" },
  { key: "formulario.nombre", label: "Nombre del formulario", group: "formulario" },
  { key: "formulario.respuestas", label: "Todas las respuestas", group: "formulario" },
  { key: "cita.fecha_hora", label: "Fecha y hora", group: "cita" },
  { key: "cita.fecha_hora_en", label: "Fecha y hora en inglés (Thursday, December 11 at 9:00 AM PST)", group: "cita" },
  { key: "cita.fecha", label: "Fecha", group: "cita" },
  { key: "cita.dia_en", label: "Today / Tomorrow (o el día) según cuándo sale el mensaje", group: "cita" },
  { key: "cita.dia", label: "hoy / mañana (o el día) según cuándo sale el mensaje", group: "cita" },
  { key: "cita.hora", label: "Hora", group: "cita" },
  { key: "cita.direccion", label: "Dirección (calle, ciudad, estado)", group: "cita" },
  { key: "cita.codigo_postal", label: "Código postal", group: "cita" },
  { key: "cita.calendario", label: "Calendario", group: "cita" },
  { key: "cita.estado", label: "Estado (confirmada / cancelada)", group: "cita" },
  { key: "cita.respuestas", label: "Respuestas del formulario de la cita", group: "cita" },
  { key: "cita.enlace", label: "Enlace de la vista pública", group: "cita" },
  { key: "venta.concepto", label: "Concepto", group: "venta" },
  { key: "venta.monto", label: "Monto", group: "venta" },
  { key: "venta.estado", label: "Estado", group: "venta" },
  { key: "mensaje.remitente", label: "Quién escribe (nombre y teléfono)", group: "mensaje" },
  { key: "mensaje.texto", label: "Texto del mensaje", group: "mensaje" },
  { key: "mensaje.icono_modo", label: "🤖 (IA) o 🧑 (humano)", group: "mensaje" },
  { key: "aviso.titulo", label: "Título del aviso", group: "aviso" },
  { key: "aviso.texto", label: "Detalle del aviso", group: "aviso" },
  { key: "etiqueta.nombre", label: "Etiqueta añadida", group: "etiqueta" },
  { key: "agenda.fecha", label: "Fecha de hoy", group: "agenda" },
  { key: "agenda.total", label: "Cantidad de citas de hoy", group: "agenda" },
  { key: "agenda.citas_hoy", label: "Lista de citas de hoy (hora · contacto · calendario)", group: "agenda" },
  { key: "agenda.citas_hoy_detalle", label: "Citas de hoy con teléfono y dirección (un bloque por cita)", group: "agenda" },
  { key: "agenda.citas_hoy_whatsapp", label: "Citas de hoy en una línea para plantillas de WhatsApp (1️⃣ ESTIMADO 1 || …)", group: "agenda" },
  { key: "agenda.resumen_whatsapp", label: "Resumen para plantillas de WhatsApp: cuántas citas, hora y nombre de cada una, y el link del calendario con su contraseña", group: "agenda" },
  { key: "cuenta.nombre", label: "Nombre de la cuenta", group: "cuenta" },
  { key: "cuenta.telefono", label: "Teléfono de la cuenta (Ajustes › Mi Cuenta)", group: "cuenta" },
];

/**
 * Variables que se pueden usar con estos disparadores (todas las de cualquiera de ellos: si la automatización
 * arranca por otro, las que no apliquen quedan en blanco).
 */
export function variablesFor(types: (TriggerType | string | null | undefined)[]): VarDef[] {
  const groups = new Set<VarGroup>(["cuenta"]);
  for (const t of types) for (const g of triggerDef(t)?.vars ?? []) groups.add(g);
  return VARIABLES.filter((v) => groups.has(v.group));
}

// ─── Agenda del día ──────────────────────────────────────────────────────────────────────────────

export interface AgendaEntry {
  hour: number;
  minute: number;
  /** Datos de la ficha del contacto (respaldo si el formulario no los trae). */
  contactName?: string | null;
  contactPhone?: string | null;
  /** Respuestas del formulario de la cita, en el orden del formulario. */
  answers: { label: string; value: string }[];
}

export const clock12 = (h: number, m: number) => `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;

const ADDRESS_PARTS: RegExp[] = [
  /street|address|direcci[oó]n|calle|domicilio/i,
  /city|ciudad/i,
  /state|estado|provincia/i,
  /zip|postal/i,
];
const NAME_RE = /^(full\s*)?name$|^nombre/i;
const PHONE_RE = /phone|tel[eé]fono|celular|whatsapp|m[oó]vil/i;
const EMAIL_RE_LABEL = /e-?mail|correo/i;

/**
 * Bloque de una cita para el resumen del día:
 *   9:30 AM: Juan Pérez
 *   +1 555 123 4567
 *   123 Main St, Austin, TX, 78701
 * La dirección sale de las respuestas del formulario (calle, ciudad, estado y zip, en ese orden). Las líneas sin dato no salen.
 */
function agendaParts(e: AgendaEntry): { time: string; name: string; phone: string; address: string } {
  const answers = e.answers.filter((a) => a.value?.trim() && !EMAIL_RE_LABEL.test(a.label));
  const used = new Set<number>();
  const take = (re: RegExp) => {
    const i = answers.findIndex((a, idx) => !used.has(idx) && re.test(a.label));
    if (i < 0) return "";
    used.add(i);
    return answers[i].value.trim();
  };
  const name = take(NAME_RE) || (e.contactName ?? "").trim() || "Sin nombre";
  const phone = (e.contactPhone ?? "").trim() || take(PHONE_RE);
  if (e.contactPhone?.trim()) take(PHONE_RE); // que el teléfono del formulario no se confunda con la dirección
  const address = ADDRESS_PARTS.map(take).filter(Boolean).join(", ");
  return { time: clock12(e.hour, e.minute), name, phone, address };
}

export function agendaDetailBlock(e: AgendaEntry): string {
  const { time, name, phone, address } = agendaParts(e);
  return [`${time}: ${name}`, phone, address].filter(Boolean).join("\n");
}

/** Meta acepta como máximo 4 espacios seguidos en una variable de plantilla. */
export const WA_MAX_SPACES = "    ";
/** Separador entre citas en la lista de WhatsApp. */
export const WA_AGENDA_GAP = " ——— ";

const KEYCAPS = ["0️⃣", "1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣"];
/** Número con emojis: 1️⃣ … 9️⃣, 🔟 y desde el 11 un emoji por cifra (1️⃣1️⃣). */
export const keycapNumber = (n: number): string =>
  n === 10 ? "🔟" : String(n).split("").map((d) => KEYCAPS[Number(d)]).join("");

/**
 * Citas del día en UNA línea para una variable de plantilla de WhatsApp (Meta no admite saltos de línea ahí):
 *   1️⃣ *ESTIMADO 1* || 9:30 AM - Juan Pérez 📞 +1 555 123 4567 📍 123 Main St, Austin, TX, 78701 ——— 2️⃣ *ESTIMADO 2* || …
 * Los datos que falten no salen.
 */
export function agendaWhatsApp(entries: AgendaEntry[]): string {
  if (!entries.length) return "No hay citas para hoy.";
  return entries.map((e, i) => {
    const { time, name, phone, address } = agendaParts(e);
    return [`${keycapNumber(i + 1)} *ESTIMADO ${i + 1}* || ${time} - ${name}`, phone && `📞 ${phone}`, address && `📍 ${address}`]
      .filter(Boolean).join(" ");
  }).join(WA_AGENDA_GAP);
}

/** Enlace público de un calendario (y su contraseña) para el resumen de WhatsApp. */
export interface AgendaCalendarLink { name?: string | null; url: string; password?: string | null }

/**
 * Resumen de las citas del día para UNA variable de plantilla de WhatsApp, con el enlace al calendario público en vez
 * del detalle de cada cita:
 *   📅 Tienes 3 estimados con: 9:30 AM Juan Pérez, 11:00 AM María López, 2:00 PM Carlos Ruiz. Revísalos en tu
 *   calendario: https://sitio.com/c/k7m2q9xp 🔑 La contraseña es: _Geo2026_
 * La contraseña va en cursiva (guiones bajos) salvo que traiga _, *, ~ o ` : esos romperían el formato de WhatsApp y
 * saldría mal, así que en ese caso va en texto plano.
 * Sin enlace que mostrar (link apagado o sin dirección del sitio) devuelve la lista completa de siempre, para no dejar
 * al dueño sin sus citas. Si los nombres no caben, se recortan ellos («y 3 más»): el enlace y la contraseña no se cortan
 * nunca, que son lo que hace falta para ver el resto.
 */
export function agendaWhatsAppResumen(entries: AgendaEntry[], links: AgendaCalendarLink[], max = 900): string {
  if (!entries.length) return "No hay citas para hoy.";
  if (!links.length) return agendaWhatsApp(entries);
  const flat = (t: string) => t.replace(/\s+/g, " ").trim();
  const n = entries.length;
  const head = `📅 Tienes ${n} ${n === 1 ? "estimado" : "estimados"} con: `;
  const where = links.map((l) => {
    const word = l.password ? flat(l.password) : "";
    const pass = word ? ` 🔑 La contraseña es: ${/[_*~`]/.test(word) ? word : `_${word}_`}` : "";
    const label = links.length > 1 && l.name ? `${flat(l.name)}: ` : "";
    return `${label}${l.url}${pass}`;
  }).join(" | ");
  const tail = `. Revís${n === 1 ? "alo" : "alos"} en tu calendario: ${where}`;
  const names = entries.map((e) => { const p = agendaParts(e); return flat(`${p.time} ${p.name}`); });
  const budget = max - head.length - tail.length - 14; // 14 = « y 99 más»
  let shown = names.length;
  while (shown > 1 && names.slice(0, shown).join(", ").length > budget) shown--;
  const list = names.slice(0, shown).join(", ") + (shown < names.length ? ` y ${names.length - shown} más` : "");
  return `${head}${list}${tail}`;
}

/**
 * Dirección de una cita a partir de las respuestas del formulario: calle, ciudad y estado juntos, y el código postal
 * aparte (como {{contact.full_address}} y {{contact.postal_code}} en GoHighLevel).
 */
export function appointmentAddress(answers: { label: string; value: string }[]): { address: string; zip: string } {
  const list = answers.filter((a) => a.value?.trim() && !EMAIL_RE_LABEL.test(a.label) && !PHONE_RE.test(a.label));
  const used = new Set<number>();
  const take = (re: RegExp) => {
    const i = list.findIndex((a, idx) => !used.has(idx) && re.test(a.label));
    if (i < 0) return "";
    used.add(i);
    return list[i].value.trim();
  };
  const [street, city, state, zip] = ADDRESS_PARTS.map(take);
  return { address: [street, city, state].filter(Boolean).join(", "), zip };
}

/** Todas las citas del día, una por bloque y separadas por una línea en blanco. */
export const agendaDetail = (entries: AgendaEntry[]) =>
  entries.length ? entries.map(agendaDetailBlock).join("\n\n") : "No hay citas para hoy.";

/**
 * Fecha y hora de una cita como las escribe el motor (run-automations): cita.fecha_hora igual que formatWhen de
 * booking-meta, cita.fecha, cita.hora y cita.fecha_hora_en.
 */
export function appointmentWhenVars(startMs: number, tz: string): Vars {
  const d = new Date(startMs);
  const fecha = new Intl.DateTimeFormat("es", { timeZone: tz, weekday: "long", day: "numeric", month: "long" }).format(d);
  const hora = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(d);
  const fechaEn = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric" }).format(d);
  return { "cita.fecha_hora": `${fecha} a las ${hora}`, "cita.fecha": fecha, "cita.hora": hora, "cita.fecha_hora_en": `${fechaEn} at ${hora}` };
}

/**
 * Cuándo es la cita respecto de cuándo sale el mensaje: «Today» / «Tomorrow» (cita.dia_en) y «hoy» / «mañana»
 * (cita.dia); más lejos, el día de la semana.
 */
export function relativeDayVars(startMs: number, nowMs: number, tz: string): Vars {
  const a = localDate(startMs, tz), n = localDate(nowMs, tz);
  const days = Math.round((Date.UTC(a.y, a.m - 1, a.d) - Date.UTC(n.y, n.m - 1, n.d)) / 86_400_000);
  const d = new Date(startMs);
  if (days === 0) return { "cita.dia_en": "Today", "cita.dia": "hoy" };
  if (days === 1) return { "cita.dia_en": "Tomorrow", "cita.dia": "mañana" };
  return {
    "cita.dia_en": new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long" }).format(d),
    "cita.dia": new Intl.DateTimeFormat("es", { timeZone: tz, weekday: "long" }).format(d),
  };
}

/**
 * Valores de ejemplo para las vistas previas del editor: un contacto ficticio con una cita mañana a las 9:00 en la
 * zona de la cuenta, y el nombre y teléfono reales de la cuenta si se conocen.
 */
export function exampleVars(o: { accountName?: string | null; accountPhone?: string | null; tz: string; now?: number }): Vars {
  const now = o.now ?? Date.now();
  const today = localDate(now, o.tz);
  const tomorrow = localDate(wallClockToUtc(today.y, today.m, today.d, 12, 0, o.tz) + 86_400_000, o.tz);
  const startMs = wallClockToUtc(tomorrow.y, tomorrow.m, tomorrow.d, 9, 0, o.tz);
  const answers = [
    { label: "Name", value: "John Smith" }, { label: "Phone Number", value: "+1 (305) 555-0142" },
    { label: "Street Address", value: "1234 Oak St" }, { label: "City", value: "Los Angeles" },
    { label: "State", value: "CA" }, { label: "ZIP Code", value: "90012" },
  ];
  const { address, zip } = appointmentAddress(answers);
  const agenda: AgendaEntry[] = [
    { hour: 9, minute: 0, contactName: "John Smith", contactPhone: "+1 (305) 555-0142", answers },
    { hour: 14, minute: 30, contactName: "Maria Lopez", contactPhone: "+1 (305) 555-0199", answers: [{ label: "Street Address", value: "55 Pine Ave" }, { label: "City", value: "Pasadena" }] },
  ];
  return {
    "contacto.nombre": "John Smith",
    "contacto.telefono": "+1 (305) 555-0142",
    "contacto.email": "john@example.com",
    "contacto.empresa": "Smith Landscaping",
    "contacto.etiquetas": "estimado",
    "formulario.nombre": "Solicitud de estimado",
    "formulario.respuestas": answers.map((a) => `• ${a.label}: ${a.value}`).join("\n"),
    ...Object.fromEntries(answers.map((a) => [answerVarKey(a.label), a.value])),
    ...appointmentWhenVars(startMs, o.tz),
    ...relativeDayVars(startMs, now, o.tz),
    "cita.direccion": address,
    "cita.codigo_postal": zip,
    "cita.calendario": "Book your appointment",
    "cita.estado": "Confirmada",
    "cita.respuestas": answers.map((a) => `• ${a.label}: ${a.value}`).join("\n"),
    "cita.enlace": "https://acrosoftlabs.com/calendario/…",
    "venta.concepto": "Poda de árboles",
    "venta.monto": "450 USD",
    "venta.estado": "Pagada",
    "mensaje.remitente": "John Smith (+1 305 555 0142)",
    "mensaje.texto": "Hola, quiero un estimado",
    "mensaje.icono_modo": "🤖",
    "aviso.titulo": "Comprobante recibido",
    "aviso.texto": "John Smith envió un comprobante de pago.",
    "etiqueta.nombre": "estimado",
    "agenda.fecha": new Intl.DateTimeFormat("es", { timeZone: o.tz, weekday: "long", day: "numeric", month: "long" }).format(new Date(now)),
    "agenda.total": String(agenda.length),
    "agenda.citas_hoy": agenda.map((e) => `• ${clock12(e.hour, e.minute)} · ${e.contactName} (${e.contactPhone}) · Book your appointment`).join("\n"),
    "agenda.citas_hoy_detalle": agendaDetail(agenda),
    "agenda.citas_hoy_whatsapp": agendaWhatsApp(agenda),
    "agenda.resumen_whatsapp": agendaWhatsAppResumen(agenda, [{ url: "https://acrosoftlabs.com/c/k7m2q9xp", password: "Geo2026" }]),
    "cuenta.nombre": o.accountName?.trim() || "Mi negocio",
    "cuenta.telefono": displayPhone(o.accountPhone ?? "") || "(305) 555-0100",
  };
}

/** Respuestas sueltas de un formulario: {{respuesta.Nombre del campo}}. */
export const answerVarKey = (label: string) => `respuesta.${label}`;

export type Vars = Record<string, string>;

/**
 * Reemplaza {{variables}}. Una variable desconocida o vacía queda en blanco, y si una línea con variables
 * se queda vacía (o solo con separadores sueltos como «·»), se quita entera.
 */
export function renderTemplate(text: string, vars: Vars): string {
  if (!text) return "";
  const lines = text.split("\n").map((line) => {
    if (!/\{\{[^}]+\}\}/.test(line)) return line;
    const out = line.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, key: string) => vars[key] ?? "");
    const cleaned = out
      .replace(/(\s*[·|,-]\s*){2,}/g, " · ")
      .replace(/^\s*[·|,-]\s*/, "")
      .replace(/\s*[·|,-]\s*$/, "");
    return cleaned.trim() ? cleaned : null;
  });
  return lines.filter((l): l is string => l !== null).join("\n").trim();
}

/** Variables {{…}} que aparecen en un texto. */
export function templateVariables(text: string): string[] {
  return Array.from(new Set(Array.from(text.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g), (m) => m[1])));
}

// ─── Plantillas de WhatsApp ──────────────────────────────────────────────────────────────────────

/** Meta limita el cuerpo de una plantilla, con las variables ya puestas, a 1024 caracteres. */
export const WA_TEMPLATE_BODY_MAX = 1024;

/**
 * Valor de una variable de plantilla de WhatsApp. Meta rechaza (error 132018) los parámetros con saltos de línea,
 * tabulaciones o más de 4 espacios seguidos, así que un texto de varias líneas se aplana: cada línea queda separada
 * por « · » y cada bloque (línea en blanco de por medio) por « | »; los espacios seguidos se dejan en 4 como máximo.
 * Vacío = «-» (Meta tampoco acepta parámetros vacíos).
 */
export function waTemplateParam(text: string): string {
  const flat = String(text ?? "")
    .replace(/\r/g, "")
    .split(/\n\s*\n/)
    .map((block) => block.split("\n").map((l) => l.trim()).filter(Boolean).join(" · "))
    .filter(Boolean)
    .join(" | ")
    .replace(/\t/g, " ")
    .replace(/ {5,}/g, WA_MAX_SPACES)
    .trim();
  return flat || "-";
}

/**
 * Valores de las variables recortados para que el cuerpo completo no pase de `max` caracteres: se acorta el valor más
 * largo (con «…») hasta que entre.
 */
export function fitWaTemplateParams(bodyText: string, params: string[], max = WA_TEMPLATE_BODY_MAX): string[] {
  const out = [...params];
  const fixed = String(bodyText ?? "").replace(/\{\{\d+\}\}/g, "").length;
  let over = fixed + out.reduce((n, p) => n + p.length, 0) - max;
  while (over > 0) {
    let longest = 0;
    out.forEach((p, i) => { if (p.length > out[longest].length) longest = i; });
    const p = out[longest];
    if (p.length <= 2) break;
    const keep = Math.max(1, p.length - over - 1);
    out[longest] = `${p.slice(0, keep).trimEnd()}…`;
    over = fixed + out.reduce((n, x) => n + x.length, 0) - max;
  }
  return out;
}

/** Varios números de WhatsApp en un mismo campo, separados por coma, punto y coma o salto de línea. */
export const splitPhones = (raw: string): string[] =>
  Array.from(new Set(String(raw ?? "").split(/[,;\n]+/).map((p) => p.trim()).filter(Boolean)));

// ─── Pasos ───────────────────────────────────────────────────────────────────────────────────────

export type ConditionOp = "equals" | "not_equals" | "contains" | "not_contains" | "empty" | "not_empty" | "gt" | "lt";

export const CONDITION_OPS: { value: ConditionOp; label: string; needsValue: boolean }[] = [
  { value: "equals", label: "es igual a", needsValue: true },
  { value: "not_equals", label: "no es igual a", needsValue: true },
  { value: "contains", label: "contiene", needsValue: true },
  { value: "not_contains", label: "no contiene", needsValue: true },
  { value: "not_empty", label: "tiene un valor", needsValue: false },
  { value: "empty", label: "está vacío", needsValue: false },
  { value: "gt", label: "es mayor que", needsValue: true },
  { value: "lt", label: "es menor que", needsValue: true },
];

export interface ConditionRule { field: string; op: ConditionOp; value?: string }

export type PushRecipient = "superadmin" | "owner" | "staff";
export type EmailRecipient = "contact" | "superadmin" | "owner" | "custom";
/** WhatsApp y SMS: el contacto, el dueño de la cuenta (su teléfono de Mi Cuenta), el superadmin o un número fijo. */
export type PhoneRecipient = "contact" | "owner" | "superadmin" | "custom";
export type SmsRecipient = PhoneRecipient;

export type Step =
  | { id: string; type: "wait"; mode: "duration"; amount: number; unit: "minutes" | "hours" | "days" }
  | { id: string; type: "wait"; mode: "until_time"; time: string; days?: number[] }
  | { id: string; type: "wait"; mode: "until_month_day"; time: string; month_days: number[] }
  | { id: string; type: "condition"; match: "all" | "any"; rules: ConditionRule[]; yes: Step[]; no: Step[] }
  | { id: string; type: "push"; to: PushRecipient[]; title: string; body: string; url?: string }
  | { id: string; type: "email"; to: EmailRecipient; address?: string; subject: string; body: string }
  | { id: string; type: "whatsapp"; to: PhoneRecipient; phone?: string; mode: "template" | "text"; template_id?: string; template_vars?: string[]; text?: string }
  | { id: string; type: "sms"; to: SmsRecipient; phone?: string; text: string };

export type StepType = Step["type"];
export type ActionType = "push" | "email" | "whatsapp" | "sms";

export const isAction = (s: Step): boolean => s.type === "push" || s.type === "email" || s.type === "whatsapp" || s.type === "sms";

/** Ruta a un paso: índices y ramas, p. ej. [2, "yes", 0] = primer paso de la rama Sí del tercer paso. */
export type StepPath = (number | "yes" | "no")[];

export function stepAt(steps: Step[], path: StepPath): Step | undefined {
  let list: Step[] = steps;
  let current: Step | undefined;
  for (let i = 0; i < path.length; i++) {
    const seg = path[i];
    if (typeof seg === "number") {
      current = list[seg];
      if (!current) return undefined;
    } else {
      if (!current || current.type !== "condition") return undefined;
      list = current[seg];
      current = undefined;
    }
  }
  return current;
}

/** Siguiente paso después de uno que no es condición; null = la automatización terminó. */
export function nextPath(steps: Step[], path: StepPath): StepPath | null {
  if (!path.length) return null;
  const next = [...path];
  next[next.length - 1] = (path[path.length - 1] as number) + 1;
  return stepAt(steps, next) ? next : null;
}

/** Primer paso de una rama de condición; null si la rama está vacía. */
export function branchPath(steps: Step[], conditionPath: StepPath, branch: "yes" | "no"): StepPath | null {
  const p: StepPath = [...conditionPath, branch, 0];
  return stepAt(steps, p) ? p : null;
}

/** Todos los pasos (incluidos los de las ramas), en orden. */
export function flattenSteps(steps: Step[]): Step[] {
  const out: Step[] = [];
  for (const s of steps) {
    out.push(s);
    if (s.type === "condition") out.push(...flattenSteps(s.yes), ...flattenSteps(s.no));
  }
  return out;
}

// ─── Condiciones ─────────────────────────────────────────────────────────────────────────────────

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function evaluateRule(rule: ConditionRule, vars: Vars): boolean {
  const actual = vars[rule.field] ?? "";
  const expected = rule.value ?? "";
  switch (rule.op) {
    case "equals": return norm(actual) === norm(expected);
    case "not_equals": return norm(actual) !== norm(expected);
    case "contains": return norm(actual).includes(norm(expected));
    case "not_contains": return !norm(actual).includes(norm(expected));
    case "empty": return actual.trim() === "";
    case "not_empty": return actual.trim() !== "";
    case "gt": case "lt": {
      const a = parseFloat(actual.replace(/[^\d.-]/g, ""));
      const b = parseFloat(expected.replace(/[^\d.-]/g, ""));
      if (Number.isNaN(a) || Number.isNaN(b)) return false;
      return rule.op === "gt" ? a > b : a < b;
    }
  }
  return false;
}

export function evaluateCondition(step: { match: "all" | "any"; rules: ConditionRule[] }, vars: Vars): boolean {
  if (!step.rules.length) return true;
  return step.match === "any"
    ? step.rules.some((r) => evaluateRule(r, vars))
    : step.rules.every((r) => evaluateRule(r, vars));
}

// ─── Tiempo ──────────────────────────────────────────────────────────────────────────────────────

export const UNIT_MS = { minutes: 60_000, hours: 3_600_000, days: 86_400_000 } as const;

export const DEFAULT_TZ = "America/La_Paz";

/** Diferencia entre la hora local de `tz` y UTC en ese instante. */
function tzOffsetMs(utcMs: number, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second")) - Math.floor(utcMs / 1000) * 1000;
}

/** Instante UTC de una hora de reloj en `tz` (año, mes 1-12, día, hora, minuto). */
export function wallClockToUtc(y: number, m: number, d: number, h: number, min: number, tz: string): number {
  const guess = Date.UTC(y, m - 1, d, h, min);
  const off = tzOffsetMs(guess, tz);
  let res = guess - off;
  const off2 = tzOffsetMs(res, tz);
  if (off2 !== off) res = guess - off2;
  return res;
}

/** Fecha local (año, mes, día, día de la semana) de un instante en `tz`. */
export function localDate(utcMs: number, tz: string): { y: number; m: number; d: number; dow: number; key: string } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" }).formatToParts(new Date(utcMs));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const y = Number(get("year")), m = Number(get("month")), d = Number(get("day"));
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { y, m, d, dow, key: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` };
}

function parseTime(time: string | undefined): { h: number; min: number } {
  const m = /^(\d{1,2}):(\d{2})$/.exec((time ?? "").trim());
  if (!m) return { h: 9, min: 0 };
  return { h: Math.min(23, Number(m[1])), min: Math.min(59, Number(m[2])) };
}

/** Próxima vez (estrictamente después de `nowMs`) que el reloj de `tz` marca `time` en uno de `days` (vacío = cualquier día). */
export function nextTimeOccurrence(nowMs: number, time: string, days: number[] | undefined, tz: string): number {
  const { h, min } = parseTime(time);
  const allowed = days && days.length ? new Set(days) : null;
  for (let i = 0; i <= 8; i++) {
    const day = localDate(nowMs + i * UNIT_MS.days, tz);
    if (allowed && !allowed.has(day.dow)) continue;
    const at = wallClockToUtc(day.y, day.m, day.d, h, min, tz);
    if (at > nowMs) return at;
  }
  return nowMs + UNIT_MS.days;
}

/**
 * Próxima vez (estrictamente después de `nowMs`) que el reloj de `tz` marca `time` en uno de los días del mes
 * `monthDays` (1-31). Un día que el mes no tiene (31 en abril) cae en el último día de ese mes.
 */
export function nextMonthDayOccurrence(nowMs: number, time: string, monthDays: number[], tz: string): number {
  const { h, min } = parseTime(time);
  const wanted = new Set((monthDays ?? []).filter((d) => d >= 1 && d <= 31));
  if (!wanted.size) return nextTimeOccurrence(nowMs, time, undefined, tz);
  for (let i = 0; i <= 62; i++) {
    const day = localDate(nowMs + i * UNIT_MS.days, tz);
    if (!monthDayHit(day, [...wanted])) continue;
    const at = wallClockToUtc(day.y, day.m, day.d, h, min, tz);
    if (at > nowMs) return at;
  }
  return nowMs + UNIT_MS.days;
}

/** Cuándo se despierta una ejecución detenida en una espera. */
export function waitUntil(step: Extract<Step, { type: "wait" }>, nowMs: number, tz: string): number {
  if (step.mode === "duration") return nowMs + Math.max(0, step.amount || 0) * UNIT_MS[step.unit];
  if (step.mode === "until_month_day") return nextMonthDayOccurrence(nowMs, step.time, step.month_days, tz);
  return nextTimeOccurrence(nowMs, step.time, step.days, tz);
}

/** Desfase (en minutos, con signo) de «antes/después de la cita»: antes es negativo. */
/** wa_no_reply: minutos de silencio del cliente que disparan la automatización. */
export function noReplyMinutes(cfg: TriggerConfig): number {
  const amount = Math.max(0, Number(cfg.offset_amount ?? 0));
  return Math.round(amount * (UNIT_MS[cfg.offset_unit ?? "hours"] / 60_000));
}

export function appointmentOffsetMinutes(trigger: TriggerType, cfg: TriggerConfig): number {
  const amount = Math.max(0, Number(cfg.offset_amount ?? 0));
  const minutes = amount * (UNIT_MS[cfg.offset_unit ?? "hours"] / 60_000);
  return trigger === "appointment_before" ? -minutes : minutes;
}

/**
 * Cuándo sale un disparador de cita para una cita que empieza en `startMs`. Con «evitar la madrugada»
 * (appointment_before + quiet_before), si la hora normal cae antes de `quiet_before` se adelanta a `quiet_send_at`
 * (20:00 por defecto) del día anterior. Si la cita se reservó después de esa hora de la noche anterior, sale a las
 * `quiet_before` de esa mañana (si todavía es antes de la cita) o, si no, apenas se reserva.
 */
export function appointmentSendAt(
  startMs: number, trigger: TriggerType, cfg: TriggerConfig, tz: string, createdMs?: number | null,
): number {
  const natural = startMs + appointmentOffsetMinutes(trigger, cfg) * 60_000;
  if (trigger !== "appointment_before" || !cfg.quiet_before) return natural;
  const day = localDate(natural, tz);
  const q = parseTime(cfg.quiet_before);
  const limit = wallClockToUtc(day.y, day.m, day.d, q.h, q.min, tz);
  if (natural >= limit) return natural;
  const prev = new Date(Date.UTC(day.y, day.m - 1, day.d - 1));
  const at = parseTime(cfg.quiet_send_at || "20:00");
  const evening = wallClockToUtc(prev.getUTCFullYear(), prev.getUTCMonth() + 1, prev.getUTCDate(), at.h, at.min, tz);
  if (!createdMs || createdMs <= evening) return evening;
  return limit < startMs ? Math.max(limit, createdMs) : Math.max(natural, createdMs);
}

/** ¿Ese día local toca según los días del mes elegidos? (un 31 cae en el último día de un mes más corto) */
function monthDayHit(day: { y: number; m: number; d: number }, monthDays: number[]): boolean {
  const lastDay = new Date(Date.UTC(day.y, day.m, 0)).getUTCDate();
  return monthDays.includes(day.d) || (day.d === lastDay && monthDays.some((d) => d > lastDay));
}

/**
 * Turno del disparador «Horario» que toca ahora, o null. Una sola vez por día (la clave es la fecha local), dentro de
 * `graceMs` después de la hora, y nunca antes de `sinceMs` (cuando se activó la automatización).
 */
export function scheduleSlotDue(nowMs: number, cfg: TriggerConfig, tz: string, sinceMs: number, graceMs = 30 * 60_000): { key: string; at: number } | null {
  const day = localDate(nowMs, tz);
  const repeat = cfg.repeat ?? "daily";
  if (repeat === "weekly" && !(cfg.days ?? []).includes(day.dow)) return null;
  if (repeat === "monthly" && !monthDayHit(day, cfg.month_days ?? [])) return null;
  const { h, min } = parseTime(cfg.time);
  const at = wallClockToUtc(day.y, day.m, day.d, h, min, tz);
  if (at > nowMs || nowMs - at > graceMs || at < sinceMs) return null;
  return { key: day.key, at };
}

export const WEEKDAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

// ─── Validación (antes de activar) ───────────────────────────────────────────────────────────────

export interface AutomationShape {
  triggers: Trigger[];
  steps: Step[];
}

// ─── SMS (Twilio, número toll-free de Acros Software LLC) ────────────────────────────────────────
// El número es de Acros Software LLC y se usa para confirmaciones y recordatorios de citas agendadas en sus
// páginas de reserva, también las de las subcuentas (son contactos de Acros Software; ver src/lib/legal.ts).
// Reglas: solo disparadores de citas; al contacto, solo si aceptó los SMS al agendar; solo números +1 (un
// toll-free de EE. UU. no entrega fuera); a quien respondió STOP no se le envía.

export const SMS_TRIGGERS: TriggerType[] = [
  "appointment_booked", "appointment_rescheduled", "appointment_cancelled", "appointment_before", "appointment_after",
];
export const SMS_OPT_OUT_TEXT = "Reply STOP to opt out.";
export const SMS_FOOTER = "— Reminders by Acros Software";
/** Pie de los SMS escritos a mano desde Comunicaciones (no son recordatorios). */
export const SMS_MANUAL_FOOTER = "— Acros Software";

/** Texto final del SMS: pie con el remitente (Twilio pide que se identifique) y, solo en el primer SMS a cada
 *  número, cómo darse de baja. No se repite lo que el mensaje ya dice. */
export function smsBody(text: string, firstToThisNumber: boolean, footerText: string = SMS_FOOTER): string {
  const body = text.trim();
  if (!body) return "";
  const footer = /acros software/i.test(body) ? "" : footerText;
  const optOut = firstToThisNumber && !/\bstop\b/i.test(body) ? SMS_OPT_OUT_TEXT : "";
  const tail = [footer, optOut].filter(Boolean).join(". ");
  return tail ? `${body}\n\n${tail}` : body;
}

/** Teléfono para leer en un mensaje: (415) 424-9613 si es de EE. UU. / Canadá; si no, tal cual. */
export function displayPhone(raw: string): string {
  const e164 = usPhoneE164(raw);
  if (!e164) return String(raw ?? "").trim();
  const d = e164.slice(2);
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

/** Número en formato +1XXXXXXXXXX, o null si no es de EE. UU. / Canadá. */
export function usPhoneE164(raw: string): string | null {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

/** Problemas que impiden activar la automatización (vacío = lista para activarse). */
export function validateAutomation(a: AutomationShape): string[] {
  const problems: string[] = [];
  const triggers = (a.triggers ?? []).filter((t) => triggerDef(t.type));
  if (!triggers.length) problems.push("Añade al menos un disparador.");
  for (const t of triggers) {
    if ((t.type === "appointment_before" || t.type === "appointment_after") && !(Number(t.config?.offset_amount) > 0)) {
      problems.push("Indica cuánto tiempo antes o después de la cita.");
    }
    if (t.type === "appointment_before" && t.config?.quiet_before
        && !(/^\d{1,2}:\d{2}$/.test(t.config.quiet_before) && /^\d{1,2}:\d{2}$/.test(t.config.quiet_send_at ?? "20:00"))) {
      problems.push("Indica las horas de «Evitar la madrugada».");
    }
    if (t.type === "wa_no_reply" && !(Number(t.config?.offset_amount) > 0)) {
      problems.push("Indica cuánto tiempo sin respuesta.");
    }
    if (t.type === "schedule") {
      if (!/^\d{1,2}:\d{2}$/.test(t.config?.time ?? "")) problems.push("Indica la hora del disparador Horario.");
      if (t.config?.repeat === "weekly" && !t.config.days?.length) problems.push("Elige al menos un día de la semana en el Horario.");
      if (t.config?.repeat === "monthly" && !t.config.month_days?.length) problems.push("Elige al menos un día del mes en el Horario.");
    }
  }
  const all = flattenSteps(a.steps);
  if (!all.some(isAction)) problems.push("Añade al menos una acción (push, email, WhatsApp o SMS).");
  if (all.some((s) => s.type === "sms") && triggers.some((t) => !SMS_TRIGGERS.includes(t.type))) {
    problems.push("Los SMS solo se pueden usar con disparadores de citas.");
  }
  for (const s of all) {
    if (s.type === "push" && (!s.to.length || !s.title.trim())) problems.push("Una notificación push no tiene destinatario o título.");
    if (s.type === "email" && (!s.subject.trim() || !s.body.trim() || (s.to === "custom" && !s.address?.trim()))) problems.push("Un email no tiene asunto, mensaje o destinatario.");
    if (s.type === "whatsapp") {
      if (s.to === "custom" && !s.phone?.trim()) problems.push("Un WhatsApp no tiene número de destino.");
      if (s.mode === "template" && !s.template_id) problems.push("Un WhatsApp no tiene plantilla elegida.");
      if (s.mode === "text" && !s.text?.trim()) problems.push("Un WhatsApp no tiene mensaje.");
    }
    if (s.type === "sms") {
      if (!s.text.trim()) problems.push("Un SMS no tiene mensaje.");
      if (s.to === "custom" && !s.phone?.trim()) problems.push("Un SMS no tiene número de destino.");
    }
    if (s.type === "condition" && !s.rules.length) problems.push("Una condición no tiene reglas.");
    if (s.type === "wait" && s.mode === "duration" && !(s.amount > 0)) problems.push("Una espera no tiene duración.");
    if (s.type === "wait" && s.mode === "until_month_day" && !s.month_days?.length) problems.push("Una espera no tiene día del mes.");
  }
  return Array.from(new Set(problems));
}
