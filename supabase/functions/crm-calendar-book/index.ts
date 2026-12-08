import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sanitizeText, isValidUUID, isValidEmail, isValidPhone, isValidDate, isValidHour, isValidMinute } from "../_shared/validate.ts";
import { PUBLIC_CORS_HEADERS } from "../_shared/cors.ts";
import { isTenantSuspended } from "../_shared/tenant-access.ts";
import { applyBookingPlaceholders, buildBookingVars, parseBookingMeta } from "../_shared/booking-meta.ts";
import { pushBookingToAdmin } from "../_shared/booking-push-supabase.ts";
import { buildFormAnswers } from "../_shared/appointment-answers.ts";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

function respond(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...PUBLIC_CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function extractContact(fields: any[], data: Record<string, any>) {
  let name = "", email = "", phone = "", firstTextFieldId: string | null = null;
  for (const field of fields) {
    const raw = data?.[field.id];
    if (raw === undefined || raw === null || Array.isArray(raw)) continue;
    const val = String(raw).trim();
    if (!val) continue;
    if (field.type === "email" && !email) { email = val; continue; }
    if (field.type === "phone" && !phone) { phone = val; continue; }
    if (field.type === "text") {
      if (field.locked && !name) { name = val; continue; }
      if (!firstTextFieldId) firstTextFieldId = field.id;
    }
  }
  if (!name) {
    for (const field of fields) {
      if (field.type !== "text") continue;
      const label = String(field.label ?? "").toLowerCase();
      if ((label.includes("nombre") || label.includes("name")) && data?.[field.id]) {
        const val = String(data[field.id]).trim();
        if (val) { name = val; break; }
      }
    }
  }
  if (!name && firstTextFieldId && data?.[firstTextFieldId]) name = String(data[firstTextFieldId]).trim();
  if (!name)  name  = String(data?.name  ?? data?.["f-name"]  ?? "").trim();
  if (!email) email = String(data?.email ?? data?.["f-email"] ?? "").trim();
  if (!phone) phone = String(data?.phone ?? data?.["f-phone"] ?? "").trim();
  return { name, email, phone };
}

const SCHEDULE_KEY = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

function amPmToMinutes(t: string): number {
  const [timePart, period] = t.split(" ");
  const [h, m] = timePart.split(":").map(Number);
  const h24 = period === "AM" ? (h === 12 ? 0 : h) : (h === 12 ? 12 : h + 12);
  return h24 * 60 + (m || 0);
}

function slotFitsAvailability(
  avail: any,
  dayOfWeek: number,
  slotStartMin: number,
  duration: number,
): boolean {
  if (!avail || typeof avail !== "object") return true;
  const day = avail[SCHEDULE_KEY[dayOfWeek]];
  if (!day?.open) return false;
  const slotEndMin = slotStartMin + duration;
  const slots = (day.slots as { from: string; to: string }[] | undefined) ?? [];
  return slots.some((s) => {
    const from = amPmToMinutes(s.from);
    const to   = amPmToMinutes(s.to);
    return slotStartMin >= from && slotEndMin <= to;
  });
}

function isBlockedBySlots(
  blocks: any[],
  dateKey: string,
  slotStartMin: number,
): boolean {
  return blocks.some((b) => {
    if (b.type === "fullday" && b.date === dateKey) return true;
    if (b.type === "range" && b.range_start && b.range_end) {
      return dateKey >= b.range_start && dateKey <= b.range_end;
    }
    if (b.type === "hours" && b.date === dateKey && b.start_hour != null && b.end_hour != null) {
      const startTotal = b.start_hour * 60 + (b.start_minute ?? 0);
      const endTotal   = b.end_hour   * 60 + (b.end_minute   ?? 0);
      return slotStartMin >= startTotal && slotStartMin < endTotal;
    }
    return false;
  });
}

function isValidSlug(s: unknown): s is string {
  return typeof s === "string" && s.length > 0 && s.length <= 100 && /^[a-z0-9-]+$/i.test(s);
}

function isValidYear(y: unknown): y is number {
  return typeof y === "number" && Number.isInteger(y) && y >= 2000 && y <= 2100;
}

function isValidMonthIndex(m: unknown): m is number {
  return typeof m === "number" && Number.isInteger(m) && m >= 0 && m <= 11;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: PUBLIC_CORS_HEADERS });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return respond({ error: "JSON inválido" }, 400);
  }

  const action = body?.action as string | undefined;
  const isReadRequest = action === "get_config" || action === "get_appointments";

  // ── Rate limiting ──────────────────────────────────────────────────────────
  // Leer el calendario (config/disponibilidad) ocurre en cada visita y en cada
  // cambio de mes, así que tiene un límite más holgado que el de reservar.
  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    ?? req.headers.get("x-real-ip")
    ?? "unknown";
  const { data: allowed, error: rlErr } = await supabase.rpc("check_rate_limit", {
    p_key: isReadRequest ? `crm-calendar-read:${clientIp}` : `crm-calendar-book:${clientIp}`,
    p_window_seconds: 3600,
    p_max_count: isReadRequest ? 120 : 20,
  });
  if (rlErr) console.error("rate_limit check error (non-blocking):", rlErr);
  if (allowed === false) {
    return new Response(JSON.stringify({ error: "Demasiadas solicitudes. Intenta más tarde." }), {
      status: 429,
      headers: { ...PUBLIC_CORS_HEADERS, "Content-Type": "application/json", "Retry-After": "3600" },
    });
  }

  // ── Configuración pública del calendario ────────────────────────────────────
  // Antes el navegador leía crm_calendar_config, crm_appointments, crm_blocked_slots,
  // crm_business_profile y crm_forms directo con la anon key. Esas políticas no podían
  // distinguir "el calendario que estoy abriendo" del resto de calendarios de todos los
  // tenants, así que se cerraron (ver anon hardening 2026-08-15). Ahora se sirve solo lo
  // del calendar_id pedido, con las columnas justas — nada de google_token, reminder_rules
  // ni el user_id del dueño.
  if (action === "get_config") {
    const { calendar_id } = body;
    if (!isValidUUID(calendar_id) && !isValidSlug(calendar_id)) {
      return respond({ error: "calendar_id inválido" }, 400);
    }
    const isUUID = isValidUUID(calendar_id);

    const { data: calendar, error: calError } = await supabase
      .from("crm_calendar_config")
      .select("id, user_id, name, description, duration_min, buffer_min, min_advance_hours, max_future_days, availability, timezone, language, linked_form_id, facebook_pixel_id, slug, sms_reminders_enabled")
      .eq(isUUID ? "id" : "slug", calendar_id)
      .single();

    if (calError || !calendar) return respond({ error: "Calendario no encontrado" }, 404);
    // Servicio del dueño suspendido (sin pagar): el calendario embebido deja de funcionar.
    if (await isTenantSuspended(supabase, calendar.user_id)) return respond({ error: "Calendario no encontrado" }, 404);

    const [{ data: profile }, { data: blockedSlots }, formResult] = await Promise.all([
      supabase
        .from("crm_business_profile")
        .select("color_primary, color_secondary, color_accent, logo_url, theme, timezone, business_name")
        .eq("user_id", calendar.user_id)
        .maybeSingle(),
      supabase
        .from("crm_blocked_slots")
        .select("type, date, start_hour, start_minute, end_hour, end_minute, range_start, range_end")
        .eq("calendar_id", calendar.id),
      calendar.linked_form_id
        ? supabase.from("crm_forms").select("fields").eq("id", calendar.linked_form_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const { user_id: _userId, ...publicCalendar } = calendar as any;

    return respond({
      calendar: publicCalendar,
      profile: profile ?? null,
      blockedSlots: blockedSlots ?? [],
      formFields: (formResult as any)?.data?.fields ?? null,
    });
  }

  if (action === "get_appointments") {
    const { calendar_id, year, month } = body;
    if (!isValidUUID(calendar_id)) return respond({ error: "calendar_id inválido" }, 400);
    if (!isValidYear(year) || !isValidMonthIndex(month)) {
      return respond({ error: "year/month inválidos" }, 400);
    }

    const startDate = `${year}-${String(month + 1).padStart(2, "0")}-01`;
    const lastDay = new Date(year, month + 1, 0).getDate();
    const endDate = `${year}-${String(month + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

    const { data: appointments, error: apptsError } = await supabase
      .from("crm_appointments")
      .select("date, hour, minute, duration_min")
      .eq("calendar_id", calendar_id)
      .gte("date", startDate)
      .lte("date", endDate)
      .neq("status", "cancelled");

    if (apptsError) return respond({ error: "Error al leer disponibilidad" }, 500);
    return respond({ appointments: appointments ?? [] });
  }

  try {
    const { calendar_id, date, hour, minute: rawMinute, form_data, terms_accepted_at } = body;
    const minute: number = typeof rawMinute === "number" ? Math.floor(rawMinute) : 0;

    if (!isValidUUID(calendar_id))   return respond({ error: "calendar_id inválido" }, 400);
    if (!isValidDate(date))          return respond({ error: "Fecha inválida. Formato requerido: YYYY-MM-DD" }, 400);
    if (!isValidHour(hour))          return respond({ error: "Hora inválida. Debe ser un entero entre 0 y 23" }, 400);
    if (!isValidMinute(minute))      return respond({ error: "Minuto inválido. Debe ser un entero entre 0 y 59" }, 400);
    if (form_data !== undefined && (typeof form_data !== "object" || Array.isArray(form_data))) {
      return respond({ error: "form_data debe ser un objeto" }, 400);
    }

    const { data: calendar, error: calError } = await supabase
      .from("crm_calendar_config")
      .select("user_id, duration_min, buffer_min, min_advance_hours, max_future_days, name, linked_form_id, availability, reminder_rules, timezone, sms_reminders_enabled")
      .eq("id", calendar_id)
      .single();

    if (calError || !calendar) return respond({ error: "Calendar not found" }, 404);
    if (await isTenantSuspended(supabase, calendar.user_id)) return respond({ error: "Calendar not found" }, 404);

    const duration: number = calendar.duration_min ?? 30;
    const buffer: number   = (calendar as any).buffer_min ?? 0;
    const minAdvanceHours: number = (calendar as any).min_advance_hours ?? 1;
    const maxFutureDays: number   = (calendar as any).max_future_days ?? 60;

    const calTz: string = (calendar as any).timezone ?? "America/La_Paz";

    const [yy, mm, dd] = date.split("-").map(Number);

    // Converts wall-clock time in calTz → absolute UTC ms (2-iteration convergence for DST)
    const wallClockToUtcMs = (y: number, mo: number, d: number, h: number, min: number): number => {
      const fmt = new Intl.DateTimeFormat("en", {
        timeZone: calTz,
        year: "numeric", month: "numeric", day: "numeric",
        hour: "numeric", minute: "numeric", hour12: false,
      });
      let utcMs = Date.UTC(y, mo - 1, d, h, min);
      for (let i = 0; i < 2; i++) {
        const parts = fmt.formatToParts(new Date(utcMs));
        const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
        const dh = get("hour") % 24;
        const displayedMs = Date.UTC(get("year"), get("month") - 1, get("day"), dh, get("minute"));
        utcMs += Date.UTC(y, mo - 1, d, h, min) - displayedMs;
      }
      return utcMs;
    };

    const scheduledMs = wallClockToUtcMs(yy, mm, dd, hour, minute);
    const nowMs = Date.now();

    if (scheduledMs < nowMs + minAdvanceHours * 3600_000) {
      return respond({ error: `Debe reservar con al menos ${minAdvanceHours}h de anticipación` }, 422);
    }

    // "Today" in the calendar timezone
    const todayParts = new Intl.DateTimeFormat("en-CA", {
      timeZone: calTz, year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(new Date(nowMs));
    const getPart = (t: string) => Number(todayParts.find((p) => p.type === t)?.value ?? 0);
    const tyr = getPart("year"), tmo = getPart("month"), tdy = getPart("day");
    const maxMs = wallClockToUtcMs(tyr, tmo, tdy + maxFutureDays, 0, 0);
    const bookingMs = wallClockToUtcMs(yy, mm, dd, 0, 0);
    if (bookingMs > maxMs) {
      return respond({ error: `No se puede reservar más allá de ${maxFutureDays} días en el futuro` }, 422);
    }

    const requestedStart   = hour * 60 + minute;
    const requestedEnd     = requestedStart + duration;

    // Validate the slot fits the weekly availability (day open + slot_start+duration within open range).
    // L-26: catches the past-closing case (e.g., 17:30 + 60 min when business closes at 18:00).
    const dayOfWeek = new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay();
    if (!slotFitsAvailability((calendar as any).availability, dayOfWeek, requestedStart, duration)) {
      return respond({ error: "El horario solicitado está fuera de la disponibilidad del calendario" }, 422);
    }

    // Validate against user-defined blocked slots (hours / fullday / range).
    const { data: blocks } = await supabase
      .from("crm_blocked_slots")
      .select("type, date, start_hour, start_minute, end_hour, end_minute, range_start, range_end")
      .eq("calendar_id", calendar_id);

    if (isBlockedBySlots(blocks ?? [], date, requestedStart)) {
      return respond({ error: "El horario solicitado está reservado" }, 409);
    }

    const { data: dayAppts } = await supabase
      .from("crm_appointments")
      .select("hour, minute, duration_min")
      .eq("calendar_id", calendar_id)
      .eq("date", date)
      .neq("status", "cancelled");

    const hasConflict = (dayAppts ?? []).some((a: any) => {
      const aStart = a.hour * 60 + (a.minute ?? 0);
      const aEnd   = aStart + (a.duration_min ?? duration);
      return requestedEnd + buffer > aStart && aEnd + buffer > requestedStart;
    });

    if (hasConflict) return respond({ error: "Slot already booked" }, 409);

    let fields: any[] = [];
    if (calendar.linked_form_id) {
      const { data: form } = await supabase
        .from("crm_forms")
        .select("fields")
        .eq("id", calendar.linked_form_id)
        .single();
      if (form) {
        if (Array.isArray(form.fields)) fields = form.fields as any[];
      }
    }

    const rawContact = extractContact(fields, form_data ?? {});
    const name  = sanitizeText(rawContact.name, 200);
    const email = isValidEmail(rawContact.email) ? rawContact.email.toLowerCase().slice(0, 254) : "";
    const phone = isValidPhone(rawContact.phone) ? sanitizeText(rawContact.phone, 30) : "";

    // Datos extra que manda la página (todos opcionales y sanitizados): etiqueta de origen del contacto, respuestas de confirmación
    // y la zona horaria del visitante. Se usan para etiquetar al contacto, guardar el negocio y completar los correos de reserva.
    const meta = parseBookingMeta(body.booking_meta);
    const sourceTag = meta.source;
    const business = sanitizeText((form_data as Record<string, unknown> | undefined)?.field_business, 200);
    const bookingVars = buildBookingVars({ business, scheduledMs, visitorTz: meta.visitorTz || calTz, answers: meta.answers });
    const applyBookingVars = (text: string): string => applyBookingPlaceholders(text, bookingVars);

    const formKey = calendar.linked_form_id ?? "booking";
    // Consentimiento de SMS (checkbox propio del formulario, opcional y sin marcar de fábrica). Solo cuenta si el
    // calendario tiene SMS activado, la persona lo marcó y dejó un teléfono válido. Se guarda la PRUEBA: cuándo,
    // el texto exacto que vio, el teléfono y el calendario (Twilio / las operadoras pueden pedirla). Queda en el
    // contacto, fuera de las respuestas del formulario, y un reingreso sin marcar NO la borra (solo STOP la revoca).
    const smsIn = body.sms_consent as { accepted?: unknown; text?: unknown } | undefined;
    const smsConsent = smsIn?.accepted === true && calendar.sms_reminders_enabled === true && phone
      ? { _sms_consent: {
          granted_at: new Date().toISOString(),
          phone,
          calendar_id,
          source: "calendar",
          text: sanitizeText(typeof smsIn.text === "string" ? smsIn.text : "", 800),
        } }
      : {};

    const formDataToStore = {
      ...(form_data && Object.keys(form_data).length > 0 ? { [formKey]: form_data } : {}),
      ...smsConsent,
    };

    let contactId: string | null = null;

    if (email) {
      const { data: existingContact } = await supabase
        .from("crm_contacts")
        .select("id, custom_fields, tags")
        .eq("user_id", calendar.user_id)
        .eq("email", email)
        .maybeSingle();

      if (existingContact) {
        contactId = existingContact.id;
        const mergedFields = { ...((existingContact.custom_fields as object) ?? {}), ...formDataToStore };
        await supabase.from("crm_contacts").update({
          ...(name ? { name } : {}),
          ...(phone ? { phone } : {}),
          ...(business ? { company: business } : {}),
          ...(sourceTag ? { tags: Array.from(new Set([...(((existingContact as any).tags as string[]) ?? []), sourceTag])) } : {}),
          custom_fields: mergedFields,
        }).eq("id", contactId);
      } else {
        const { data: nc } = await supabase.from("crm_contacts").insert({
          user_id: calendar.user_id, name: name || "Sin nombre", email,
          phone: phone || null, tags: sourceTag ? [sourceTag] : [],
          company: business || null, notes: null, custom_fields: formDataToStore,
        }).select("id").single();
        contactId = nc?.id ?? null;
      }
    } else if (name) {
      const { data: nc } = await supabase.from("crm_contacts").insert({
        user_id: calendar.user_id, name, email: null,
        phone: phone || null, tags: sourceTag ? [sourceTag] : [],
        company: business || null, notes: null, custom_fields: formDataToStore,
      }).select("id").single();
      contactId = nc?.id ?? null;
    }

    // Copia de lo que llenó, guardada en la cita: de ahí sale el texto para copiar (CRM y link público).
    const formAnswers = [
      ...buildFormAnswers(fields, form_data ?? {}).map((a) => ({ label: sanitizeText(a.label, 300), value: sanitizeText(a.value, 1000) })),
      ...meta.answers,
    ].filter((a) => a.label && a.value);

    const termsAt: string | null = typeof terms_accepted_at === "string" ? terms_accepted_at : null;
    const { data: appointment, error: apptError } = await supabase
      .from("crm_appointments")
      .insert({
        user_id: calendar.user_id, contact_id: contactId,
        calendar_id, date, hour, minute, duration_min: calendar.duration_min ?? 30,
        service: null, status: "confirmed", notes: null,
        terms_accepted_at: termsAt,
        form_answers: formAnswers.length ? formAnswers : null,
      })
      .select("id")
      .single();

    if (apptError) throw apptError;

    try {
      await supabase.from("crm_logs").insert({
        user_id: calendar.user_id,
        action: "create",
        entity: "appointment",
        entity_id: appointment.id,
        description: `Cita agendada con ${name || email || "cliente"} el ${date} a las ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")} hs vía ${calendar.name ?? "calendario"}`,
      });
    } catch (e) {
      console.error("Log insert (non-fatal):", e);
    }

    // ── Fire on_booking confirmation rules immediately ────────────────────────
    try {
      const allRules = ((calendar as any).reminder_rules ?? []) as any[];
      const onBookingRules = allRules.filter((r: any) => r.timing === "on_booking");

      if (onBookingRules.length > 0) {
        const nowIso = new Date().toISOString();
        let queued = 0;

        const ruleGetChannels = (rule: any) => {
          if (rule.channels) return rule.channels as { email: boolean; whatsapp: boolean };
          return { email: rule.channel === "email", whatsapp: rule.channel === "whatsapp" };
        };

        for (const rule of onBookingRules) {
          const ruleChannels = ruleGetChannels(rule);

          if (rule.recipient === "contact") {
            const emailVal = ruleChannels.email ? (email || "") : "";
            const phoneVal = ruleChannels.whatsapp ? (phone || "") : "";
            const hasEmail = ruleChannels.email && !!emailVal;
            const hasPhone = ruleChannels.whatsapp && !!phoneVal;
            if (!hasEmail && !hasPhone) continue;
            const msg = rule.content?.trim()
              || `Hola ${name || "Cliente"}, confirmamos tu cita el ${date} a las ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")} hs con ${calendar.name ?? "nosotros"}.`;
            const { data: rem } = await supabase.from("crm_reminders").insert({
              user_id: calendar.user_id, appointment_id: appointment.id, contact_id: contactId,
              type: rule.channel,
              channels: ruleChannels,
              recipient_email: hasEmail ? emailVal : null,
              recipient_phone: hasPhone ? phoneVal : null,
              scheduled_at: nowIso, subject: rule.subject ? (applyBookingVars(rule.subject).trim() || null) : null, message: applyBookingVars(msg), status: "pending", is_auto: true,
              business_target: `rule:${calendar_id}:${rule.id}:contact`,
              whatsapp_template_id:  rule.whatsapp_template_id ?? null,
              whatsapp_variable_map: rule.whatsapp_variable_map ?? null,
            }).select("id").single();
            if (rem?.id) { await supabase.from("crm_reminder_queue").insert({ reminder_id: rem.id }); queued++; }

          } else {
            const targets: string[] = rule.businessTargets?.length
              ? rule.businessTargets
              : rule.businessTarget ? [rule.businessTarget] : ["admin"];

            for (const targetId of targets) {
              let emailVal = "";
              let phoneVal = "";
              if (targetId === "admin") {
                const { data: profile } = await supabase
                  .from("crm_business_profile").select("contact_email, contact_phone, whatsapp")
                  .eq("user_id", calendar.user_id).single();
                emailVal = profile?.contact_email ?? "";
                phoneVal = profile?.contact_phone ?? (profile as any)?.whatsapp ?? "";
                if (!emailVal && ruleChannels.email) {
                  const { data: { user: authUser } } = await supabase.auth.admin.getUserById(calendar.user_id);
                  emailVal = authUser?.email ?? "";
                }
              } else {
                const { data: staff } = await supabase
                  .from("crm_staff").select("email, phone").eq("id", targetId).single();
                emailVal = staff?.email ?? "";
                phoneVal = staff?.phone ?? "";
              }
              const hasEmail = ruleChannels.email && !!emailVal;
              const hasPhone = ruleChannels.whatsapp && !!phoneVal;
              if (!hasEmail && !hasPhone) continue;
              const msg = rule.content?.trim()
                || `Cita confirmada: ${name || email || "Cliente"} el ${date} a las ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")} hs.`;
              const { data: rem } = await supabase.from("crm_reminders").insert({
                user_id: calendar.user_id, appointment_id: appointment.id, contact_id: contactId,
                type: rule.channel,
                channels: ruleChannels,
                recipient_email: hasEmail ? emailVal : null,
                recipient_phone: hasPhone ? phoneVal : null,
                scheduled_at: nowIso, subject: rule.subject ? (applyBookingVars(rule.subject).trim() || null) : null, message: applyBookingVars(msg), status: "pending", is_auto: true,
                business_target: `rule:${calendar_id}:${rule.id}:${targetId}`,
                whatsapp_template_id:  rule.whatsapp_template_id ?? null,
                whatsapp_variable_map: rule.whatsapp_variable_map ?? null,
              }).select("id").single();
              if (rem?.id) { await supabase.from("crm_reminder_queue").insert({ reminder_id: rem.id }); queued++; }
            }
          }
        }

        if (queued > 0) {
          const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
          const serviceKey  = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
          fetch(`${supabaseUrl}/functions/v1/send-reminders`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "Authorization": `Bearer ${serviceKey}` },
          }).catch(() => {});
        }
      }
    } catch (e) {
      console.error("on_booking reminders (non-fatal):", e);
    }

    // ── Sync to Google Calendar (fire-and-forget) ────────────────────────────
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey  = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    fetch(`${supabaseUrl}/functions/v1/sync-to-google`, {
      method:  "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${serviceKey}` },
      body:    JSON.stringify({ appointment_id: appointment.id, action: "create" }),
    }).catch(() => {});

    // ── Aviso push al superadmin (todos los calendarios) ──────────────────────
    // Va al final y no puede romper la reserva: nunca lanza y espera como máximo unos segundos (ver _shared/booking-push.ts).
    const pushStatus = await pushBookingToAdmin(supabase, {
      calendarOwnerId: calendar.user_id, calendarId: calendar_id, appointmentId: appointment.id, date,
      source: sourceTag, name: name || email || phone, business, scheduledMs, tz: calTz,
    });
    if (pushStatus === "timeout" || pushStatus === "error") console.error("[booking-push] resultado:", pushStatus);

    return respond({ appointment_id: appointment.id, contact_id: contactId });
  } catch (err) {
    console.error(err);
    return respond({ error: "Internal server error" }, 500);
  }
});
