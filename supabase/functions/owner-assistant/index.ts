/**
 * Asistente IA para los dueños de subcuenta, por el WhatsApp del superadmin.
 *
 * Los avisos de citas a los dueños salen del número del superadmin, así que sus respuestas llegan a su bandeja.
 * whatsapp-webhook invoca esta función (en vez de ai-agent) cuando quien escribe es el dueño de una subcuenta activa
 * y el chat está en modo IA. El asistente consulta sus citas y contactos, reprograma, cancela (borra), agenda y
 * anota, siempre dentro de SU cuenta.
 *
 * Aislamiento: la cuenta sale de wa_owner_account(superadmin, teléfono) aquí mismo, nunca del cuerpo de la petición
 * ni del modelo, y cada consulta y escritura va filtrada por ese user_id (un id de otra cuenta no encuentra nada).
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireInternal } from "../_shared/internal-auth.ts";
import { recipientField } from "../_shared/wa-recipient.ts";
import { sendPushToUsers } from "../_shared/push.ts";
import { emitAutomationEvent } from "../_shared/automation-events.ts";
import { appointmentAnswers } from "../_shared/appointment-answers.ts";
import { appointmentAddress, DEFAULT_TZ } from "../_shared/automation-core.ts";
import {
  OWNER_ASSISTANT_RULES, OWNER_TOOLS, addDays, buildOwnerContext, findConflicts, formatSlotEs, isValidDate, isValidTime,
  localDate, looksLikePhone, phoneDigits, safeLike, slotStartMs, toWhatsAppText, formatEarlier, splitHistory, type ChatRow,
} from "../_shared/owner-assistant-core.ts";

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY")!;
const GRAPH = "https://graph.facebook.com/v21.0";

const DEFAULT_MODEL = "claude-haiku-5-5";
// Igual que ai-agent: Haiku 5.5 puede declinar (stop_reason "refusal") sin fallback del lado del servidor.
const REFUSAL_FALLBACK_MODEL = "claude-sonnet-5-5";
const MAX_TOKENS = 1024;
const THINKING_HEADROOM = 2048;
const MAX_TOOL_ROUNDS = 8;
// Por debajo de la ventana de agrupación del webhook (8 s), como en ai-agent.
const DEBOUNCE_GUARD_MS = 6_000;
const HISTORY_LIMIT = 30;
const TOOL_RESULT_MAX = 6000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v)).trim();

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

interface Calendar { id: string; name: string; timezone: string; duration_min: number; linked_form_id: string | null }

interface Account {
  id: string;
  adminId: string;
  businessName: string;
  ownerName: string | null;
  tz: string;
  calendars: Calendar[];
  formFields: Map<string, unknown>;
}

// ─── Cuenta ──────────────────────────────────────────────────────────────────────────────────────

async function loadAccount(accountId: string, adminId: string): Promise<Account> {
  const [{ data: bp }, { data: cals }] = await Promise.all([
    supabase.from("crm_business_profile").select("business_name, first_name, last_name, timezone").eq("user_id", accountId).maybeSingle(),
    supabase.from("crm_calendar_config").select("id, name, timezone, duration_min, linked_form_id").eq("user_id", accountId).order("created_at"),
  ]);
  const calendars: Calendar[] = ((cals ?? []) as Row[]).map((c) => ({
    id: c.id, name: str(c.name) || "Calendario", timezone: str(c.timezone) || str(bp?.timezone) || DEFAULT_TZ,
    duration_min: Number(c.duration_min) || 60, linked_form_id: c.linked_form_id ?? null,
  }));
  const formIds = [...new Set(calendars.map((c) => c.linked_form_id).filter(Boolean))] as string[];
  const formFields = new Map<string, unknown>();
  if (formIds.length) {
    const { data: forms } = await supabase.from("crm_forms").select("id, fields").in("id", formIds);
    for (const f of (forms ?? []) as Row[]) formFields.set(f.id, f.fields);
  }
  return {
    id: accountId, adminId,
    businessName: str(bp?.business_name) || "su negocio",
    ownerName: [str(bp?.first_name), str(bp?.last_name)].filter(Boolean).join(" ") || null,
    tz: calendars[0]?.timezone || str(bp?.timezone) || DEFAULT_TZ,
    calendars, formFields,
  };
}

const calendarOf = (acc: Account, id: string | null) => acc.calendars.find((c) => c.id === id) ?? null;
const tzOf = (acc: Account, calendarId: string | null) => calendarOf(acc, calendarId)?.timezone ?? acc.tz;

const APPT_COLUMNS = "id, date, hour, minute, duration_min, status, notes, service, calendar_id, contact_id, form_answers, crm_contacts(id, name, phone, email, company, custom_fields)";

/** Una línea por cita, con todo lo que el dueño suele preguntar. */
function describeAppt(acc: Account, a: Row): string {
  const cal = calendarOf(acc, a.calendar_id);
  const contact = a.crm_contacts ?? null;
  const answers = appointmentAnswers({
    stored: a.form_answers, contact, formId: cal?.linked_form_id ?? null,
    fields: cal?.linked_form_id ? acc.formFields.get(cal.linked_form_id) : null,
  });
  const { address, zip } = appointmentAddress(answers);
  const parts = [
    `[cita ${a.id}]`,
    formatSlotEs(a as { date: string; hour: number; minute: number | null }, tzOf(acc, a.calendar_id)),
    str(contact?.name) || "(sin nombre)",
    str(contact?.phone),
    [address, zip].filter(Boolean).join(" "),
    str(a.service) ? `Servicio: ${str(a.service)}` : "",
    str(a.notes) ? `Notas: ${str(a.notes).slice(0, 300)}` : "",
    a.status === "cancelled" ? "CANCELADA" : "",
    acc.calendars.length > 1 && cal ? `Calendario: ${cal.name}` : "",
    contact?.id ? `[contacto ${contact.id}]` : "",
  ];
  return parts.filter(Boolean).join(" · ");
}

async function upcomingAppointments(acc: Account, nowMs: number): Promise<string[]> {
  const today = localDate(nowMs, acc.tz);
  const { data } = await supabase.from("crm_appointments").select(APPT_COLUMNS)
    .eq("user_id", acc.id).eq("status", "confirmed").gte("date", addDays(today, -1)).lte("date", addDays(today, 14))
    .order("date").order("hour").order("minute").limit(40);
  return ((data ?? []) as Row[])
    .filter((a) => slotStartMs(a as never, tzOf(acc, a.calendar_id)) >= nowMs - 2 * 3600_000)
    .slice(0, 30)
    .map((a) => describeAppt(acc, a));
}

/** Avisos de WhatsApp a este número que quedaron en Comunicaciones (los anteriores a que existiera el chat). */
async function recentNotices(phone: string): Promise<string[]> {
  const digits = phoneDigits(phone);
  const key = digits.length === 10 ? `1${digits}` : digits;
  const since = new Date(Date.now() - 10 * 86400_000).toISOString();
  const { data } = await supabase.from("crm_comm_messages").select("body, created_at")
    .eq("phone", key).eq("channel", "whatsapp").eq("direction", "out").eq("status", "sent").gte("created_at", since)
    .order("created_at", { ascending: false }).limit(6);
  return ((data ?? []) as Row[]).reverse().map((m) => `(${str(m.created_at).slice(0, 16).replace("T", " ")} UTC)\n${str(m.body).slice(0, 700)}`);
}

// ─── Herramientas ────────────────────────────────────────────────────────────────────────────────

async function findContactIds(acc: Account, q: string, limit = 15): Promise<Row[]> {
  const cols = "id, name, phone, email, tags, notes";
  if (looksLikePhone(q)) {
    const tail = phoneDigits(q).slice(-7);
    const { data } = await supabase.from("crm_contacts").select(cols).eq("user_id", acc.id).ilike("phone", `%${tail.slice(-4)}%`).limit(200);
    return ((data ?? []) as Row[]).filter((c) => phoneDigits(c.phone).endsWith(tail)).slice(0, limit);
  }
  const term = safeLike(q);
  if (!term) return [];
  const { data } = await supabase.from("crm_contacts").select(cols).eq("user_id", acc.id)
    .or(`name.ilike.%${term}%,email.ilike.%${term}%`).order("created_at", { ascending: false }).limit(limit);
  return (data ?? []) as Row[];
}

async function loadAppt(acc: Account, id: unknown): Promise<Row | null> {
  if (typeof id !== "string" || !id) return null;
  const { data } = await supabase.from("crm_appointments").select(APPT_COLUMNS).eq("id", id).eq("user_id", acc.id).maybeSingle();
  return (data as Row | null) ?? null;
}

async function sameDayAppts(acc: Account, date: string): Promise<Row[]> {
  const { data } = await supabase.from("crm_appointments").select(APPT_COLUMNS)
    .eq("user_id", acc.id).eq("status", "confirmed").eq("date", date);
  return (data ?? []) as Row[];
}

function conflictNote(acc: Account, conflicts: Row[]): string {
  if (!conflicts.length) return "";
  return `\nAVISO: choca con ${conflicts.length === 1 ? "otra cita" : `${conflicts.length} citas`}:\n${conflicts.map((c) => describeAppt(acc, c)).join("\n")}`;
}

/** Google Calendar del calendario, si está conectado (mismo camino que el CRM y ai-agent). */
async function syncGoogle(appointmentId: string, action: "create" | "update" | "delete"): Promise<void> {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  try {
    await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/sync-to-google`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ appointment_id: appointmentId, action }),
    });
  } catch (e) {
    console.error("[owner-assistant] sync-to-google:", e);
  }
}

function e164(raw: string): string | null {
  const d = phoneDigits(raw);
  if (d.length === 10) return `+1${d}`;
  if (d.length >= 7 && d.length <= 15) return `+${d}`;
  return null;
}

function makeExecutor(acc: Account, phone: string) {
  const nowMs = () => Date.now();

  const checkWhen = (input: Row): string | null => {
    if (!isValidDate(input.fecha)) return "Fecha inválida: usa YYYY-MM-DD de la tabla de días.";
    if (!isValidTime(input.hora, input.minuto)) return "Hora inválida: hora 0-23 y minuto 0-59.";
    return null;
  };

  const tools: Record<string, (input: Row) => Promise<string>> = {
    async buscar_citas(input) {
      const today = localDate(nowMs(), acc.tz);
      const q = str(input.buscar);
      let desde = isValidDate(input.desde) ? input.desde : (q ? addDays(today, -90) : today);
      let hasta = isValidDate(input.hasta) ? input.hasta : addDays(desde, q ? 180 : 30);
      if (hasta < desde) [desde, hasta] = [hasta, desde];
      let query = supabase.from("crm_appointments").select(APPT_COLUMNS).eq("user_id", acc.id)
        .gte("date", desde).lte("date", hasta).order("date").order("hour").order("minute").limit(40);
      if (q) {
        const contacts = await findContactIds(acc, q, 30);
        if (!contacts.length) return `No hay contactos que coincidan con «${q}».`;
        query = query.in("contact_id", contacts.map((c) => c.id));
      }
      const { data, error } = await query;
      if (error) throw error;
      const rows = (data ?? []) as Row[];
      if (!rows.length) return `No hay citas entre ${desde} y ${hasta}${q ? ` para «${q}»` : ""}.`;
      return `Citas entre ${desde} y ${hasta}:\n${rows.map((a) => describeAppt(acc, a)).join("\n")}`;
    },

    async buscar_contactos(input) {
      const q = str(input.buscar);
      if (!q) return "Falta qué buscar.";
      const rows = await findContactIds(acc, q);
      if (!rows.length) return `No hay contactos que coincidan con «${q}».`;
      return rows.map((c) => [
        `[contacto ${c.id}]`, str(c.name) || "(sin nombre)", str(c.phone), str(c.email),
        (c.tags ?? []).length ? `Etiquetas: ${(c.tags as string[]).join(", ")}` : "",
      ].filter(Boolean).join(" · ")).join("\n");
    },

    async ver_contacto(input) {
      const id = str(input.contacto_id);
      const { data: c } = await supabase.from("crm_contacts").select("id, name, phone, email, company, tags, notes, custom_fields, created_at")
        .eq("id", id).eq("user_id", acc.id).maybeSingle();
      if (!c) return "No existe ese contacto en esta cuenta.";
      const [{ data: notes }, { data: appts }] = await Promise.all([
        supabase.from("crm_contact_notes").select("body, created_at").eq("contact_id", c.id).eq("user_id", acc.id)
          .order("created_at", { ascending: false }).limit(10),
        supabase.from("crm_appointments").select(APPT_COLUMNS).eq("contact_id", c.id).eq("user_id", acc.id)
          .order("date", { ascending: false }).limit(10),
      ]);
      const cal = acc.calendars[0];
      const answers = appointmentAnswers({
        stored: null, contact: c, formId: cal?.linked_form_id ?? null,
        fields: cal?.linked_form_id ? acc.formFields.get(cal.linked_form_id) : null,
      });
      return [
        `[contacto ${c.id}] ${str(c.name) || "(sin nombre)"}`,
        [str(c.phone), str(c.email), str(c.company)].filter(Boolean).join(" · "),
        (c.tags ?? []).length ? `Etiquetas: ${(c.tags as string[]).join(", ")}` : "",
        str(c.notes) ? `Notas de la ficha: ${str(c.notes).slice(0, 800)}` : "",
        answers.length ? `Formulario:\n${answers.map((a) => `• ${a.label}: ${a.value}`).join("\n")}` : "",
        (notes ?? []).length ? `Notas:\n${(notes as Row[]).map((n) => `• (${str(n.created_at).slice(0, 10)}) ${str(n.body).slice(0, 400)}`).join("\n")}` : "",
        `Citas:\n${(appts ?? []).length ? (appts as Row[]).map((a) => describeAppt(acc, a)).join("\n") : "(ninguna)"}`,
      ].filter(Boolean).join("\n");
    },

    async reprogramar_cita(input) {
      const appt = await loadAppt(acc, input.cita_id);
      if (!appt) return "No existe esa cita en esta cuenta.";
      if (appt.status !== "confirmed") return "Esa cita está cancelada.";
      const bad = checkWhen(input);
      if (bad) return bad;
      const tz = tzOf(acc, appt.calendar_id);
      const next = { date: input.fecha as string, hour: input.hora as number, minute: input.minuto as number };
      if (slotStartMs(next, tz) < nowMs()) return "Esa fecha y hora ya pasaron.";
      const before = describeAppt(acc, appt);
      const conflicts = findConflicts({
        ...next, duration_min: appt.duration_min ?? calendarOf(acc, appt.calendar_id)?.duration_min ?? 60,
        calendar_id: appt.calendar_id, ignoreId: appt.id,
      }, (await sameDayAppts(acc, next.date)) as never[]) as Row[];
      const notify = input.avisar_cliente !== false;
      const summary = `Cita: ${before}\nNueva fecha: ${formatSlotEs(next, tz)}${conflictNote(acc, conflicts)}`;
      if (input.confirmado !== true) return `VISTA PREVIA, todavía no se cambió nada.\n${summary}\n${notify ? "Al confirmar, al cliente le llega un SMS con la nueva hora (si aceptó SMS)." : "No se le enviará SMS al cliente."}\nPregúntale al dueño si lo confirma.`;

      // Por RPC: el SMS de «reprogramada» lo dispara un trigger, y solo se puede silenciar en la misma transacción.
      const { error } = await supabase.rpc("owner_reschedule_appointment", {
        p_user: acc.id, p_id: appt.id, p_date: next.date, p_hour: next.hour, p_minute: next.minute, p_notify: notify,
      });
      if (error) throw error;
      await syncGoogle(appt.id, "update");
      return `HECHO: la cita quedó reprogramada.\n${summary}\n${notify ? "Al cliente le llega un SMS con la nueva hora si aceptó recibir SMS." : "No se le envió SMS al cliente."}`;
    },

    async cancelar_cita(input) {
      const appt = await loadAppt(acc, input.cita_id);
      if (!appt) return "No existe esa cita en esta cuenta.";
      const summary = `Cita: ${describeAppt(acc, appt)}`;
      // De una cita que ya pasó nunca se avisa.
      const past = slotStartMs(appt as never, tzOf(acc, appt.calendar_id)) < nowMs();
      const notify = appt.status === "confirmed" && !past && input.avisar_cliente !== false;
      const noSms = past ? "La cita ya pasó: no se envía SMS al cliente." : "No se envía SMS al cliente.";
      if (input.confirmado !== true) return `VISTA PREVIA, todavía no se borró nada.\n${summary}\n${notify ? "Al confirmar, al cliente le llega un SMS de cancelación (si aceptó SMS)." : noSms}\nPregúntale al dueño si confirma cancelarla (se borra del calendario).`;

      // Google primero: necesita la fila (google_event_id) para borrar el evento.
      await syncGoogle(appt.id, "delete");
      const { error } = await supabase.from("crm_appointments").delete().eq("id", appt.id).eq("user_id", acc.id);
      if (error) throw error;
      // La cita ya no existe: el SMS de «cita cancelada» toma sus datos del evento.
      if (notify) {
        await emitAutomationEvent(supabase, {
          user_id: acc.id, type: "appointment_cancelled", contact_id: appt.contact_id ?? null,
          payload: {
            appointment_id: appt.id, calendar_id: appt.calendar_id,
            appointment_snapshot: {
              date: appt.date, hour: appt.hour, minute: appt.minute, calendar_id: appt.calendar_id, form_answers: appt.form_answers,
            },
          },
        });
      }
      return `HECHO: la cita se canceló y se borró del calendario.\n${summary}\n${notify ? "Al cliente le llega un SMS de cancelación si aceptó recibir SMS." : noSms}`;
    },

    async agendar_cita(input) {
      const bad = checkWhen(input);
      if (bad) return bad;
      let cal: Calendar | null = null;
      if (str(input.calendario_id)) cal = calendarOf(acc, str(input.calendario_id));
      else if (acc.calendars.length === 1) cal = acc.calendars[0];
      if (!cal) {
        return acc.calendars.length
          ? `Indica calendario_id. Calendarios: ${acc.calendars.map((c) => `«${c.name}» (${c.id})`).join(", ")}`
          : "Esta cuenta no tiene calendario.";
      }
      const next = { date: input.fecha as string, hour: input.hora as number, minute: input.minuto as number };
      if (slotStartMs(next, cal.timezone) < nowMs()) return "Esa fecha y hora ya pasaron.";

      // Contacto: el indicado, uno existente con ese teléfono o uno nuevo.
      let contact: Row | null = null;
      if (str(input.contacto_id)) {
        const { data } = await supabase.from("crm_contacts").select("id, name, phone").eq("id", str(input.contacto_id)).eq("user_id", acc.id).maybeSingle();
        if (!data) return "No existe ese contacto en esta cuenta.";
        contact = data;
      } else {
        const name = str(input.nombre);
        if (!name) return "Falta el contacto: usa contacto_id o nombre (y teléfono) del cliente nuevo.";
        const phoneNew = str(input.telefono);
        if (phoneNew && !e164(phoneNew)) return "El teléfono no es válido.";
        if (phoneNew) contact = (await findContactIds(acc, phoneNew, 1))[0] ?? null;
        if (!contact) contact = { id: null, name, phone: phoneNew ? e164(phoneNew) : null };
      }

      const conflicts = findConflicts({ ...next, duration_min: cal.duration_min, calendar_id: cal.id }, (await sameDayAppts(acc, next.date)) as never[]) as Row[];
      const who = `${str(contact!.name)}${contact!.phone ? ` (${contact!.phone})` : ""}${contact!.id ? "" : " — contacto nuevo"}`;
      const summary = `Cliente: ${who}\nFecha: ${formatSlotEs(next, cal.timezone)}${str(input.notas) ? `\nNotas: ${str(input.notas)}` : ""}${conflictNote(acc, conflicts)}`;
      if (input.confirmado !== true) return `VISTA PREVIA, todavía no se agendó nada.\n${summary}\nPregúntale al dueño si lo confirma.`;

      if (!contact!.id) {
        const { data: created, error } = await supabase.from("crm_contacts")
          .insert({ user_id: acc.id, name: contact!.name, phone: contact!.phone }).select("id").single();
        if (error) throw error;
        contact!.id = created.id;
      }
      const { data: appt, error } = await supabase.from("crm_appointments").insert({
        user_id: acc.id, calendar_id: cal.id, contact_id: contact!.id, ...next, duration_min: cal.duration_min,
        status: "confirmed", notes: str(input.notas) || null, source: "owner_assistant",
      }).select("id").single();
      if (error) throw error;
      await syncGoogle(appt.id, "create");
      return `HECHO: cita agendada [cita ${appt.id}].\n${summary}`;
    },

    async agregar_nota(input) {
      const nota = str(input.nota).slice(0, 2000);
      if (!nota) return "La nota está vacía.";
      const { data: c } = await supabase.from("crm_contacts").select("id, name").eq("id", str(input.contacto_id)).eq("user_id", acc.id).maybeSingle();
      if (!c) return "No existe ese contacto en esta cuenta.";
      const { error } = await supabase.from("crm_contact_notes").insert({ contact_id: c.id, user_id: acc.id, body: nota });
      if (error) throw error;
      return `HECHO: nota agregada a ${str(c.name)}.`;
    },

    async pasar_a_daniel(input) {
      const resumen = str(input.resumen) || "El dueño necesita ayuda.";
      const res = await sendPushToUsers(supabase, [acc.adminId], {
        title: `💬 ${acc.businessName} necesita algo`.slice(0, 100),
        body: resumen.slice(0, 180),
        url: "/crm",
      }, { source: "system", accountId: acc.id });
      console.log(`[owner-assistant] aviso a Daniel (${phone}): push ${res.successCount}/${res.recipients}`);
      return "HECHO: Daniel ya recibió el aviso.";
    },
  };

  return async (name: string, input: Row): Promise<{ content: string; is_error?: boolean }> => {
    const fn = tools[name];
    if (!fn) return { content: `Herramienta desconocida: ${name}`, is_error: true };
    try {
      return { content: (await fn(input ?? {})).slice(0, TOOL_RESULT_MAX) };
    } catch (e) {
      console.error(`[owner-assistant] ${name}:`, e);
      return { content: `Error: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500), is_error: true };
    }
  };
}

// ─── Claude ──────────────────────────────────────────────────────────────────────────────────────

class RefusalError extends Error {}

async function claudeCall(model: string, system: unknown[], messages: unknown[]): Promise<Row> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model, max_tokens: MAX_TOKENS + THINKING_HEADROOM, output_config: { effort: "medium" },
      system, tools: OWNER_TOOLS, messages,
    }),
  });
  if (!res.ok) throw new Error(`Claude API ${res.status}: ${(await res.text()).slice(0, 500)}`);
  const out = await res.json();
  if (out?.stop_reason === "refusal") throw new RefusalError("refusal");
  return out;
}

async function runAgent(model: string, system: unknown[], history: unknown[], exec: ReturnType<typeof makeExecutor>): Promise<string> {
  const messages = [...history];
  let current = model;
  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    let out: Row;
    try {
      out = await claudeCall(current, system, messages);
    } catch (e) {
      if (!(e instanceof RefusalError) || current === REFUSAL_FALLBACK_MODEL) throw e;
      console.warn("[owner-assistant] refusal; reintento con", REFUSAL_FALLBACK_MODEL);
      current = REFUSAL_FALLBACK_MODEL;
      out = await claudeCall(current, system, messages);
    }
    const content = (out.content ?? []) as Row[];
    if (out.stop_reason === "tool_use") {
      messages.push({ role: "assistant", content });
      const calls = content.filter((b) => b.type === "tool_use");
      const results = await Promise.all(calls.map(async (b) => ({ type: "tool_result", tool_use_id: b.id, ...(await exec(b.name, b.input)) })));
      messages.push({ role: "user", content: results });
      continue;
    }
    const text = content.filter((b) => b.type === "text").map((b) => str(b.text)).join("\n").trim();
    if (!text) throw new Error(`Claude no devolvió texto (stop_reason ${out.stop_reason})`);
    return text;
  }
  throw new Error("Demasiadas vueltas de herramientas");
}

/** Historial del chat como mensajes de Claude: empieza por el dueño y junta los turnos seguidos del mismo lado. */
function toClaudeHistory(rows: Row[], media: { base64: string; mimeType: string; type: "image" | "document" } | null): Row[] {
  const out: Row[] = [];
  for (const m of rows) {
    const role = m.role === "user" ? "user" : "assistant";
    const text = str(m.content) || (m.media_type ? `[${m.media_type}]` : "");
    if (!text) continue;
    if (!out.length && role !== "user") continue;
    const last = out[out.length - 1];
    if (last && last.role === role) last.content = `${last.content}\n\n${text}`;
    else out.push({ role, content: text });
  }
  const last = out[out.length - 1];
  if (media && last?.role === "user") {
    last.content = [
      media.type === "image"
        ? { type: "image", source: { type: "base64", media_type: media.mimeType, data: media.base64 } }
        : { type: "document", source: { type: "base64", media_type: "application/pdf", data: media.base64 } },
      { type: "text", text: last.content },
    ];
  }
  return out;
}

// ─── WhatsApp ────────────────────────────────────────────────────────────────────────────────────

async function sendText(cfg: Row, phone: string, text: string): Promise<string | null> {
  const res = await fetch(`${GRAPH}/${cfg.phone_number_id}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...recipientField(phone), type: "text", text: { preview_url: false, body: text } }),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Graph ${res.status}: ${JSON.stringify(out?.error ?? out).slice(0, 300)}`);
  return out?.messages?.[0]?.id ?? null;
}

function sendTyping(cfg: Row, phone: string): void {
  fetch(`${GRAPH}/${cfg.phone_number_id}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", ...recipientField(phone), type: "action", action: { type: "typing", duration: 60000 } }),
  }).catch(() => {});
}

// ─── Entrada ─────────────────────────────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  const unauthorized = requireInternal(req);
  if (unauthorized) return unauthorized;

  let body: { conversation_id?: string; tenant_user_id?: string; phone?: string; debounced?: boolean; media_base64?: string; media_mime_type?: string; media_type?: string };
  try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); }
  const { conversation_id, tenant_user_id, phone } = body;
  if (!conversation_id || !tenant_user_id || !phone) return json({ error: "missing fields" }, 400);

  const { data: conv } = await supabase.from("crm_wa_conversations").select("id, user_id, phone, mode").eq("id", conversation_id).maybeSingle();
  if (!conv || conv.user_id !== tenant_user_id || conv.phone !== phone) return json({ error: "conversation mismatch" }, 400);
  if (conv.mode !== "AI") return json({ ok: true, skipped: "not_ai_mode" });

  // La cuenta la decide la base de datos por el teléfono; nada del cuerpo ni del modelo.
  const { data: accountId, error: accErr } = await supabase.rpc("wa_owner_account", { p_tenant: tenant_user_id, p_phone: phone });
  if (accErr) return json({ error: accErr.message }, 500);
  if (!accountId) return json({ ok: true, skipped: "not_an_owner" });

  const { data: underLimit } = await supabase.rpc("check_rate_limit", { p_key: `owner-assistant:${phone}`, p_window_seconds: 3600, p_max_count: 60 });
  if (underLimit === false) {
    console.warn(`[owner-assistant] límite por hora alcanzado (${phone})`);
    return json({ ok: true, skipped: "rate_limited" });
  }

  if (body.debounced) {
    const { data: lastUser } = await supabase.from("crm_wa_messages").select("created_at")
      .eq("conversation_id", conversation_id).eq("role", "user").eq("is_internal", false)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (lastUser && Date.now() - new Date(lastUser.created_at).getTime() < DEBOUNCE_GUARD_MS) return json({ ok: true, skipped: "debounced" });
  }

  const { data: cfg } = await supabase.from("crm_ai_agent_config").select("phone_number_id, access_token, model").eq("user_id", tenant_user_id).maybeSingle();
  if (!cfg?.phone_number_id || !cfg?.access_token) return json({ error: "WhatsApp del superadmin sin conectar" }, 500);

  await supabase.from("crm_wa_conversations").update({ ai_typing: true }).eq("id", conversation_id);
  sendTyping(cfg, phone);
  try {
    const acc = await loadAccount(accountId as string, tenant_user_id);
    const nowMs = Date.now();
    const [upcoming, notices, { data: rawHistory }] = await Promise.all([
      upcomingAppointments(acc, nowMs),
      recentNotices(phone),
      supabase.from("crm_wa_messages").select("role, content, media_type, origin, created_at")
        .eq("conversation_id", conversation_id).eq("is_internal", false)
        .order("created_at", { ascending: false }).limit(HISTORY_LIMIT),
    ]);
    const media = body.media_base64 && body.media_mime_type && (body.media_type === "image" || body.media_type === "document")
      ? { base64: body.media_base64, mimeType: body.media_mime_type, type: body.media_type as "image" | "document" }
      : null;
    const { current, earlier } = splitHistory(((rawHistory ?? []) as ChatRow[]).reverse());
    const history = toClaudeHistory(current, media);
    if (!history.length) return json({ ok: true, skipped: "no_user_message" });

    const system = [
      { type: "text", text: OWNER_ASSISTANT_RULES, cache_control: { type: "ephemeral", ttl: "1h" } },
      {
        type: "text",
        text: buildOwnerContext({
          businessName: acc.businessName, ownerName: acc.ownerName, tz: acc.tz, nowMs,
          calendars: acc.calendars, upcoming, earlier: formatEarlier(earlier, acc.tz),
          // Los avisos que ya están en el chat no se repiten.
          notices: notices.filter((n) => !earlier.some((m) => str(m.content).slice(0, 80) === n.slice(n.indexOf("\n") + 1).slice(0, 80))),
        }),
      },
    ];
    const reply = toWhatsAppText(await runAgent(str(cfg.model) || DEFAULT_MODEL, system, history, makeExecutor(acc, phone)));

    const waId = await sendText(cfg, phone, reply);
    await supabase.from("crm_wa_messages").insert({ conversation_id, role: "assistant", content: reply, wa_message_id: waId, delivery_status: "sent" });
    await supabase.from("crm_wa_conversations").update({ last_message_at: new Date().toISOString() }).eq("id", conversation_id);
    return json({ ok: true });
  } catch (e) {
    console.error("[owner-assistant] error:", e);
    // Se le avisa a Daniel para que conteste a mano: el dueño no se queda sin respuesta en silencio.
    await sendPushToUsers(supabase, [tenant_user_id], {
      title: "⚠️ El asistente de dueños no pudo responder",
      body: `${phone}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 180),
      url: "/crm",
    }, { source: "system", accountId: accountId as string }).catch(() => {});
    // 200 a propósito: el webhook reintenta los 5xx y un reintento podría mandarle la respuesta dos veces.
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  } finally {
    await supabase.from("crm_wa_conversations").update({ ai_typing: false }).eq("id", conversation_id);
  }
});
