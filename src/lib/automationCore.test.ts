import { describe, it, expect } from "vitest";
import { formatWhen } from "../../supabase/functions/_shared/booking-meta";
import {
  renderTemplate, templateVariables, stepAt, nextPath, branchPath, flattenSteps, evaluateCondition,
  wallClockToUtc, localDate, nextTimeOccurrence, waitUntil, nextMonthDayOccurrence, scheduleSlotDue, appointmentOffsetMinutes, noReplyMinutes, defaultTriggerConfig, smsBody, SMS_MANUAL_FOOTER, usPhoneE164, triggerDef, TRIGGER_GROUPS,
  validateAutomation, variablesFor, triggerMatchesEvent, agendaDetail, renderTemplate as render, type Step,
  appointmentAddress, agendaWhatsApp, agendaWhatsAppResumen, keycapNumber, appointmentSendAt, relativeDayVars, wallClockToUtc, waTemplateParam, fitWaTemplateParams, splitPhones, displayPhone, exampleVars, appointmentWhenVars, VARIABLES,
} from "../../supabase/functions/_shared/automation-core";

describe("renderTemplate", () => {
  it("reemplaza variables", () => {
    expect(renderTemplate("Hola {{contacto.nombre}}", { "contacto.nombre": "Ana" })).toBe("Hola Ana");
  });
  it("tolera espacios dentro de las llaves", () => {
    expect(renderTemplate("{{ contacto.nombre }}", { "contacto.nombre": "Ana" })).toBe("Ana");
  });
  it("quita la línea si las variables quedan vacías", () => {
    expect(renderTemplate("Ana\n{{contacto.empresa}}\nfin", {})).toBe("Ana\nfin");
  });
  it("limpia separadores sueltos", () => {
    expect(renderTemplate("{{contacto.nombre}} · {{contacto.empresa}}", { "contacto.nombre": "Ana" })).toBe("Ana");
    expect(renderTemplate("{{a}} · {{b}} · {{c}}", { a: "1", c: "3" })).toBe("1 · 3");
  });
  it("las líneas sin variables se respetan aunque estén vacías", () => {
    expect(renderTemplate("a\n\nb", {})).toBe("a\n\nb");
  });
  it("lista variables usadas", () => {
    expect(templateVariables("{{a}} y {{ b }} y {{a}}")).toEqual(["a", "b"]);
  });
});

const steps: Step[] = [
  { id: "w", type: "wait", mode: "duration", amount: 1, unit: "hours" },
  {
    id: "c", type: "condition", match: "all", rules: [{ field: "x", op: "equals", value: "1" }],
    yes: [{ id: "p1", type: "push", to: ["superadmin"], title: "sí", body: "" }, { id: "p2", type: "push", to: ["owner"], title: "sí2", body: "" }],
    no: [],
  },
];

describe("rutas de pasos", () => {
  it("encuentra pasos dentro de ramas", () => {
    expect(stepAt(steps, [1, "yes", 1])?.id).toBe("p2");
    expect(stepAt(steps, [1, "no", 0])).toBeUndefined();
    expect(stepAt(steps, [0, "yes", 0])).toBeUndefined();
  });
  it("avanza y termina al final de la lista", () => {
    expect(nextPath(steps, [0])).toEqual([1]);
    expect(nextPath(steps, [1, "yes", 0])).toEqual([1, "yes", 1]);
    expect(nextPath(steps, [1, "yes", 1])).toBeNull();
  });
  it("entra a una rama o termina si está vacía", () => {
    expect(branchPath(steps, [1], "yes")).toEqual([1, "yes", 0]);
    expect(branchPath(steps, [1], "no")).toBeNull();
  });
  it("aplana todos los pasos", () => {
    expect(flattenSteps(steps).map((s) => s.id)).toEqual(["w", "c", "p1", "p2"]);
  });
});

describe("condiciones", () => {
  const vars = { "contacto.etiquetas": "website-tree, consultoria-mkt-tree", "venta.monto": "$1,250.50", "contacto.email": "" };
  it("contiene sin importar mayúsculas ni tildes", () => {
    expect(evaluateCondition({ match: "all", rules: [{ field: "contacto.etiquetas", op: "contains", value: "CONSULTORÍA" }] }, { "contacto.etiquetas": "consultoria" })).toBe(true);
  });
  it("todas / alguna", () => {
    const rules = [
      { field: "contacto.etiquetas", op: "contains" as const, value: "website-tree" },
      { field: "contacto.email", op: "not_empty" as const },
    ];
    expect(evaluateCondition({ match: "all", rules }, vars)).toBe(false);
    expect(evaluateCondition({ match: "any", rules }, vars)).toBe(true);
  });
  it("compara números aunque tengan símbolos", () => {
    expect(evaluateCondition({ match: "all", rules: [{ field: "venta.monto", op: "gt", value: "1000" }] }, vars)).toBe(true);
    expect(evaluateCondition({ match: "all", rules: [{ field: "venta.monto", op: "lt", value: "abc" }] }, vars)).toBe(false);
  });
  it("sin reglas pasa por Sí", () => {
    expect(evaluateCondition({ match: "all", rules: [] }, {})).toBe(true);
  });
});

describe("tiempo", () => {
  const tz = "America/La_Paz"; // UTC-4 sin horario de verano
  it("convierte hora local a UTC", () => {
    expect(new Date(wallClockToUtc(2026, 12, 9, 9, 0, tz)).toISOString()).toBe("2026-12-09T13:00:00.000Z");
    expect(new Date(wallClockToUtc(2026, 7, 1, 9, 0, "America/New_York")).toISOString()).toBe("2026-07-01T13:00:00.000Z");
  });
  it("fecha local y día de la semana", () => {
    const d = localDate(Date.parse("2026-12-10T02:00:00Z"), tz); // 9 dic 22:00 en La Paz, miércoles
    expect(d.key).toBe("2026-12-09");
    expect(d.dow).toBe(3);
  });
  it("próxima hora: hoy si aún no pasó, si no el siguiente día permitido", () => {
    const now = Date.parse("2026-12-09T12:00:00Z"); // 08:00 La Paz, miércoles
    expect(new Date(nextTimeOccurrence(now, "09:00", [], tz)).toISOString()).toBe("2026-12-09T13:00:00.000Z");
    expect(new Date(nextTimeOccurrence(now, "07:00", [], tz)).toISOString()).toBe("2026-12-10T11:00:00.000Z");
    expect(new Date(nextTimeOccurrence(now, "09:00", [1], tz)).toISOString()).toBe("2026-12-14T13:00:00.000Z"); // lunes
  });
  it("esperas", () => {
    const now = Date.parse("2026-12-09T12:00:00Z");
    expect(waitUntil({ id: "w", type: "wait", mode: "duration", amount: 2, unit: "hours" }, now, tz)).toBe(now + 7_200_000);
    expect(waitUntil({ id: "w", type: "wait", mode: "until_time", time: "09:00" }, now, tz)).toBe(Date.parse("2026-12-09T13:00:00Z"));
  });
  it("día del mes: el próximo que toque, y el 31 cae en el último día si el mes es corto", () => {
    const now = Date.parse("2026-12-09T12:00:00Z"); // 9 dic, 08:00 La Paz
    expect(new Date(nextMonthDayOccurrence(now, "09:00", [9], tz)).toISOString()).toBe("2026-12-09T13:00:00.000Z");
    expect(new Date(nextMonthDayOccurrence(now, "09:00", [1, 15], tz)).toISOString()).toBe("2026-12-15T13:00:00.000Z");
    const feb = Date.parse("2027-02-10T12:00:00Z");
    expect(new Date(nextMonthDayOccurrence(feb, "09:00", [31], tz)).toISOString()).toBe("2027-02-28T13:00:00.000Z");
    expect(waitUntil({ id: "w", type: "wait", mode: "until_month_day", time: "09:00", month_days: [1] }, now, tz))
      .toBe(Date.parse("2027-01-01T13:00:00Z"));
  });
  it("horario: una vez por día, dentro del margen, en los días elegidos y no antes de activarse", () => {
    const at = Date.parse("2026-12-09T10:00:00Z"); // miércoles 9 dic, 06:00 La Paz
    const daily = { repeat: "daily" as const, time: "06:00" };
    expect(scheduleSlotDue(at - 60_000, daily, tz, 0)).toBeNull();
    expect(scheduleSlotDue(at + 60_000, daily, tz, 0)).toEqual({ key: "2026-12-09", at });
    expect(scheduleSlotDue(at + 31 * 60_000, daily, tz, 0)).toBeNull();
    expect(scheduleSlotDue(at + 60_000, daily, tz, at + 1)).toBeNull();
    expect(scheduleSlotDue(at + 60_000, { ...daily, repeat: "weekly", days: [3] }, tz, 0)).not.toBeNull();
    expect(scheduleSlotDue(at + 60_000, { ...daily, repeat: "weekly", days: [1] }, tz, 0)).toBeNull();
    expect(scheduleSlotDue(at + 60_000, { ...daily, repeat: "monthly", month_days: [9] }, tz, 0)).not.toBeNull();
    expect(scheduleSlotDue(at + 60_000, { ...daily, repeat: "monthly", month_days: [10] }, tz, 0)).toBeNull();
  });
  it("desfase de antes/después de la cita", () => {
    expect(appointmentOffsetMinutes("appointment_before", { offset_amount: 2, offset_unit: "hours" })).toBe(-120);
    expect(appointmentOffsetMinutes("appointment_after", { offset_amount: 1, offset_unit: "days" })).toBe(1440);
  });
});

describe("validación", () => {
  it("pide disparador y acción", () => {
    const p = validateAutomation({ triggers: [], steps: [] });
    expect(p).toContain("Añade al menos un disparador.");
    expect(p.some((x) => x.includes("al menos una acción"))).toBe(true);
  });
  it("una automatización completa no tiene problemas", () => {
    expect(validateAutomation({
      triggers: [{ id: "t1", type: "form_submitted", config: {} }, { id: "t2", type: "contact_created", config: {} }],
      steps: [{ id: "p", type: "push", to: ["superadmin"], title: "Nuevo", body: "" }],
    })).toEqual([]);
  });
  it("revisa acciones dentro de las ramas", () => {
    const p = validateAutomation({
      triggers: [{ id: "t1", type: "form_submitted", config: {} }],
      steps: [{ id: "c", type: "condition", match: "all", rules: [{ field: "a", op: "not_empty" }], yes: [{ id: "e", type: "email", to: "custom", subject: "", body: "" }], no: [] }],
    });
    expect(p.some((x) => x.includes("email"))).toBe(true);
  });
  it("pide el desfase de cada disparador antes/después de la cita", () => {
    const p = validateAutomation({
      triggers: [{ id: "t1", type: "appointment_before", config: { offset_amount: 0 } }],
      steps: [{ id: "p", type: "push", to: ["superadmin"], title: "x", body: "" }],
    });
    expect(p).toContain("Indica cuánto tiempo antes o después de la cita.");
  });
});

describe("disparadores", () => {
  it("coincide por tipo y por filtro", () => {
    const form = { id: "t", type: "form_submitted" as const, config: { form_id: "f1" } };
    expect(triggerMatchesEvent(form, "form_submitted", { form_id: "f1" })).toBe(true);
    expect(triggerMatchesEvent(form, "form_submitted", { form_id: "f2" })).toBe(false);
    expect(triggerMatchesEvent(form, "contact_created", { form_id: "f1" })).toBe(false);
    const tag = { id: "t", type: "contact_tag_added" as const, config: { tag: "Clientes VIP" } };
    expect(triggerMatchesEvent(tag, "contact_tag_added", { tag: "clientes vip" })).toBe(true);
    const anyCal = { id: "t", type: "appointment_booked" as const, config: {} };
    expect(triggerMatchesEvent(anyCal, "appointment_booked", { calendar_id: "c9" })).toBe(true);
  });
});

describe("variables por disparador", () => {
  it("una cita trae variables de cita y no de venta", () => {
    const keys = variablesFor(["appointment_booked"]).map((v) => v.key);
    expect(keys).toContain("cita.fecha_hora");
    expect(keys).not.toContain("venta.monto");
  });
  it("con varios disparadores junta las variables de todos", () => {
    const keys = variablesFor(["appointment_booked", "form_submitted"]).map((v) => v.key);
    expect(keys).toContain("cita.fecha_hora");
    expect(keys).toContain("formulario.respuestas");
  });
});

describe("agenda del día con dirección", () => {
  const geo = [
    { label: "Name", value: "Juan Pérez" },
    { label: "Phone Number", value: "+1 555 123 4567" },
    { label: "Street Address", value: "123 Main St" },
    { label: "City", value: "Austin" },
    { label: "State", value: "TX" },
    { label: "ZIP Code", value: "78701" },
  ];
  it("arma un bloque por cita con hora, nombre, teléfono y dirección", () => {
    const text = agendaDetail([
      { hour: 9, minute: 30, contactName: "Juan", contactPhone: "+15551234567", answers: geo },
      { hour: 14, minute: 0, contactName: "Ana", contactPhone: null, answers: [] },
    ]);
    expect(text).toBe("9:30 AM: Juan Pérez\n+15551234567\n123 Main St, Austin, TX, 78701\n\n2:00 PM: Ana");
  });
  it("sin citas lo dice, y el texto pasa intacto por la plantilla del email", () => {
    expect(agendaDetail([])).toBe("No hay citas para hoy.");
    const body = render("RECORDATORIOS CITAS DE HOY {{agenda.fecha}}:\n\n{{agenda.citas_hoy_detalle}}", {
      "agenda.fecha": "miércoles, 9 de diciembre",
      "agenda.citas_hoy_detalle": agendaDetail([{ hour: 9, minute: 30, answers: geo }]),
    });
    expect(body).toBe("RECORDATORIOS CITAS DE HOY miércoles, 9 de diciembre:\n\n9:30 AM: Juan Pérez\n+1 555 123 4567\n123 Main St, Austin, TX, 78701");
  });
});

describe("disparador «Sin respuesta»", () => {
  it("convierte el tiempo elegido a minutos", () => {
    expect(noReplyMinutes({ offset_amount: 6, offset_unit: "hours" })).toBe(360);
    expect(noReplyMinutes({ offset_amount: 2, offset_unit: "days" })).toBe(2880);
    expect(noReplyMinutes({ offset_amount: 45, offset_unit: "minutes" })).toBe(45);
    expect(noReplyMinutes({})).toBe(0);
  });
  it("nace con 6 horas y exige un tiempo para activarse", () => {
    expect(defaultTriggerConfig("wa_no_reply")).toEqual({ offset_amount: 6, offset_unit: "hours" });
    const push: Step = { id: "s1", type: "push", to: ["owner"], title: "t", body: "b" } as Step;
    expect(validateAutomation({ triggers: [{ id: "t1", type: "wa_no_reply", config: {} }], steps: [push] }))
      .toContain("Indica cuánto tiempo sin respuesta.");
    expect(validateAutomation({ triggers: [{ id: "t1", type: "wa_no_reply", config: { offset_amount: 6, offset_unit: "hours" } }], steps: [push] }))
      .toEqual([]);
  });
});

describe("SMS", () => {
  const sms: Step = { id: "s1", type: "sms", to: "contact", text: "Your consultation is tomorrow at 10 AM." };
  it("solo con disparadores de citas", () => {
    expect(validateAutomation({ triggers: [{ id: "t1", type: "appointment_before", config: { offset_amount: 24, offset_unit: "hours" } }], steps: [sms] })).toEqual([]);
    expect(validateAutomation({ triggers: [{ id: "t1", type: "contact_created", config: {} }], steps: [sms] }))
      .toContain("Los SMS solo se pueden usar con disparadores de citas.");
  });
  it("exige mensaje y número si es otro", () => {
    const p = validateAutomation({ triggers: [{ id: "t1", type: "appointment_booked", config: {} }], steps: [{ ...sms, to: "custom", text: " " } as Step] });
    expect(p).toContain("Un SMS no tiene mensaje.");
    expect(p).toContain("Un SMS no tiene número de destino.");
  });
  it("pie con el remitente siempre y la baja solo en el primer SMS a cada número", () => {
    expect(smsBody("Your call is tomorrow.", true)).toBe("Your call is tomorrow.\n\n— Reminders by Acros Software. Reply STOP to opt out.");
    expect(smsBody("Your call is tomorrow.", false)).toBe("Your call is tomorrow.\n\n— Reminders by Acros Software");
  });
  it("no repite lo que el mensaje ya dice", () => {
    expect(smsBody("Acros Software: your call is tomorrow. Reply STOP to opt out.", true)).toBe("Acros Software: your call is tomorrow. Reply STOP to opt out.");
    expect(smsBody("   ", true)).toBe("");
    // A mano desde Comunicaciones: pie propio, no «Reminders by».
    expect(smsBody("Hi Ana, got your message.", true, SMS_MANUAL_FOOTER)).toBe("Hi Ana, got your message.\n\n— Acros Software. Reply STOP to opt out.");
    expect(smsBody("Hi Ana, got your message.", false, SMS_MANUAL_FOOTER)).toBe("Hi Ana, got your message.\n\n— Acros Software");
  });
  it("solo números +1", () => {
    expect(usPhoneE164("(305) 555-1234")).toBe("+13055551234");
    expect(usPhoneE164("+1 305 555 1234")).toBe("+13055551234");
    expect(usPhoneE164("+591 68484191")).toBeNull();
  });
});

describe("SMS recibido", () => {
  const trigger = { id: "t1", type: "sms_received" as const, config: {} };
  const push: Step = { id: "s1", type: "push", to: ["superadmin"], title: "💬 SMS · {{mensaje.remitente}}", body: "{{mensaje.texto}}", url: "/crm" };
  it("es un disparador de la cuenta principal, en su propio grupo", () => {
    expect(triggerDef("sms_received")).toMatchObject({ group: "SMS", mainOnly: true });
    expect(TRIGGER_GROUPS).toContain("SMS");
  });
  it("trae quién escribe y el texto, igual que WhatsApp", () => {
    const keys = variablesFor(["sms_received"]).map((v) => v.key);
    expect(keys).toEqual(expect.arrayContaining(["mensaje.remitente", "mensaje.texto", "contacto.nombre", "cuenta.nombre"]));
  });
  it("coincide con su evento y no con otro", () => {
    expect(triggerMatchesEvent(trigger, "sms_received", { mensaje_texto: "Yes" })).toBe(true);
    expect(triggerMatchesEvent(trigger, "wa_message_received", {})).toBe(false);
  });
  it("se puede avisar con un push, pero no contestar por SMS automático (el número es solo para citas)", () => {
    expect(validateAutomation({ triggers: [trigger], steps: [push] })).toEqual([]);
    expect(validateAutomation({ triggers: [trigger], steps: [{ id: "s2", type: "sms", to: "contact", text: "Thanks!" }] }))
      .toContain("Los SMS solo se pueden usar con disparadores de citas.");
  });
});

describe("plantillas de WhatsApp", () => {
  it("aplana varias líneas: « · » entre líneas y « | » entre bloques", () => {
    const detail = agendaDetail([
      { hour: 9, minute: 30, contactPhone: "+1 555", answers: [{ label: "Name", value: "Ana" }, { label: "Street Address", value: "1 Main St" }] },
      { hour: 14, minute: 0, contactPhone: "+1 777", answers: [{ label: "Name", value: "Luis" }] },
    ]);
    expect(waTemplateParam(detail)).toBe("9:30 AM: Ana · +1 555 · 1 Main St | 2:00 PM: Luis · +1 777");
  });
  it("citas del día en una línea: número en emoji, ESTIMADO n en negrita, «||» antes de la hora y «———» entre citas", () => {
    const line = agendaWhatsApp([
      { hour: 8, minute: 0, contactPhone: "+1 650 555 0187", answers: [{ label: "Name", value: "Maria" }, { label: "Street Address", value: "120 Oak St" }, { label: "ZIP Code", value: "94061" }] },
      { hour: 15, minute: 0, answers: [{ label: "Name", value: "Emily" }] },
    ]);
    expect(line).toBe("1️⃣ *ESTIMADO 1* || 8:00 AM - Maria 📞 +1 650 555 0187 📍 120 Oak St, 94061 ——— 2️⃣ *ESTIMADO 2* || 3:00 PM - Emily");
    expect([keycapNumber(9), keycapNumber(10), keycapNumber(12)]).toEqual(["9️⃣", "🔟", "1️⃣2️⃣"]);
    expect(waTemplateParam(line)).toBe(line);
    expect(agendaWhatsApp([])).toBe("No hay citas para hoy.");
  });
  describe("resumen de WhatsApp con el link del calendario", () => {
    const entries = [
      { hour: 9, minute: 30, contactName: "Juan Pérez", answers: [] },
      { hour: 11, minute: 0, contactName: "María López", answers: [] },
      { hour: 14, minute: 0, contactName: "Carlos Ruiz", answers: [] },
    ];
    const link = { url: "https://sitio.com/c/k7m2q9xp", password: "Geo2026" };
    it("cuántas citas, hora y nombre de cada una, el link y la contraseña, en una sola línea", () => {
      const text = agendaWhatsAppResumen(entries, [link]);
      expect(text).toBe(
        "📅 Tienes 3 estimados con: 9:30 AM Juan Pérez, 11:00 AM María López, 2:00 PM Carlos Ruiz. Revísalos en tu calendario: https://sitio.com/c/k7m2q9xp 🔑 La contraseña es: _Geo2026_",
      );
      expect(waTemplateParam(text)).toBe(text);
    });
    it("con una sola cita habla en singular", () => {
      expect(agendaWhatsAppResumen(entries.slice(0, 1), [link])).toBe(
        "📅 Tienes 1 estimado con: 9:30 AM Juan Pérez. Revísalo en tu calendario: https://sitio.com/c/k7m2q9xp 🔑 La contraseña es: _Geo2026_",
      );
    });
    it("sin link devuelve la lista de siempre, y sin citas lo dice", () => {
      expect(agendaWhatsAppResumen(entries, [])).toBe(agendaWhatsApp(entries));
      expect(agendaWhatsAppResumen([], [link])).toBe("No hay citas para hoy.");
    });
    it("si los nombres no caben se recortan ellos, nunca el link ni la contraseña", () => {
      const many = Array.from({ length: 60 }, (_, i) => ({ hour: 8 + (i % 10), minute: 0, contactName: `Cliente Número ${i + 1}`, answers: [] }));
      const text = agendaWhatsAppResumen(many, [link]);
      expect(text.length).toBeLessThanOrEqual(900);
      expect(text).toMatch(/ y \d+ más\. Revísalos/);
      expect(text.endsWith("https://sitio.com/c/k7m2q9xp 🔑 La contraseña es: _Geo2026_")).toBe(true);
    });
    it("la contraseña con _, *, ~ o ` va en texto plano para no romper la cursiva", () => {
      for (const password of ["Geo_2026", "ab*cd12", "x~y~z123", "a`b`c123"]) {
        expect(agendaWhatsAppResumen(entries, [{ url: "https://s.com/c/aaaaaaaa", password }]).endsWith(`🔑 La contraseña es: ${password}`)).toBe(true);
      }
    });
    it("sin contraseña no pone el 🔑", () => {
      expect(agendaWhatsAppResumen(entries.slice(0, 1), [{ url: "https://s.com/c/aaaaaaaa" }])).not.toContain("🔑");
    });
    it("varios calendarios: cada link con el nombre de su calendario", () => {
      const text = agendaWhatsAppResumen(entries, [{ name: "Norte", url: "https://s.com/c/aaaaaaaa", password: "uno111" }, { name: "Sur", url: "https://s.com/c/bbbbbbbb", password: "dos222" }]);
      expect(text).toContain("Norte: https://s.com/c/aaaaaaaa 🔑 La contraseña es: _uno111_ | Sur: https://s.com/c/bbbbbbbb 🔑 La contraseña es: _dos222_");
    });
  });
  it("sin saltos, tabulaciones ni más de 4 espacios seguidos; vacío = «-»", () => {
    expect(waTemplateParam("a\tb      c")).toBe("a b    c");
    expect(waTemplateParam("   ")).toBe("-");
  });
  it("recorta el valor más largo para no pasar de 1024", () => {
    const body = "Hoy {{1}}:\n\n{{2}}\n\nBuen día.";
    const out = fitWaTemplateParams(body, ["lunes", "x".repeat(2000)]);
    const total = body.replace(/\{\{\d+\}\}/g, "").length + out.join("").length;
    expect(total).toBeLessThanOrEqual(1024);
    expect(out[0]).toBe("lunes");
    expect(out[1].endsWith("…")).toBe(true);
  });
  it("varios números en un campo", () => {
    expect(splitPhones("+1 555, +1 777; +1 555\n+591 7")).toEqual(["+1 555", "+1 777", "+591 7"]);
  });
  it("dirección y código postal de la cita", () => {
    expect(appointmentAddress([
      { label: "Name", value: "Ana" }, { label: "Phone Number", value: "+1 555" },
      { label: "Street Address", value: "1 Main St" }, { label: "City", value: "Austin" },
      { label: "State", value: "TX" }, { label: "ZIP Code", value: "78701" },
    ])).toEqual({ address: "1 Main St, Austin, TX", zip: "78701" });
  });
});

describe("variables del SMS de confirmación", () => {
  it("teléfono legible", () => {
    expect(displayPhone("+1 4154249613")).toBe("(415) 424-9613");
    expect(displayPhone("+591 68484191")).toBe("+591 68484191");
  });
});

describe("datos de ejemplo para las vistas previas", () => {
  const now = Date.UTC(2026, 11, 11, 20, 0); // viernes 11 de diciembre, 12:00 PM en Los Ángeles
  it("cita mañana a las 9:00 en la zona de la cuenta, con el mismo formato que el envío real", () => {
    const v = exampleVars({ accountName: "Geo tree service", accountPhone: "+1 4154249613", tz: "America/Los_Angeles", now });
    expect(v["cita.fecha_hora_en"]).toBe("Saturday, December 12 at 9:00 AM PST");
    expect(v["cita.fecha_hora"]).toBe(formatWhen(Date.UTC(2026, 11, 12, 17, 0), "America/Los_Angeles"));
    expect(v["cuenta.nombre"]).toBe("Geo tree service");
    expect(v["cuenta.telefono"]).toBe("(415) 424-9613");
    expect(v["cita.direccion"]).toBe("1234 Oak St, Los Angeles, CA");
  });
  it("sin datos de la cuenta usa valores genéricos", () => {
    const v = exampleVars({ tz: "America/New_York", now });
    expect(v["cuenta.nombre"]).toBe("Mi negocio");
    expect(v["cuenta.telefono"]).toBe("(305) 555-0100");
  });
  it("cubre todas las variables del editor", () => {
    const v = exampleVars({ tz: "America/La_Paz", now });
    expect(VARIABLES.filter((x) => !v[x.key]).map((x) => x.key)).toEqual([]);
  });
  it("appointmentWhenVars coincide con formatWhen", () => {
    const ms = Date.UTC(2026, 5, 1, 15, 30);
    expect(appointmentWhenVars(ms, "America/New_York")["cita.fecha_hora"]).toBe(formatWhen(ms, "America/New_York"));
  });
});

describe("recordatorio antes de la cita sin madrugada", () => {
  const tz = "America/Los_Angeles";
  const at = (y: number, m: number, d: number, h: number, min = 0) => wallClockToUtc(y, m, d, h, min, tz);
  const cfg = { offset_amount: 4, offset_unit: "hours" as const, quiet_before: "08:00", quiet_send_at: "20:00" };

  it("a las 4 horas si no cae de madrugada", () => {
    expect(appointmentSendAt(at(2026, 12, 15, 14), "appointment_before", cfg, tz)).toBe(at(2026, 12, 15, 10));
  });
  it("antes de las 8:00 se adelanta a las 20:00 del día anterior", () => {
    expect(appointmentSendAt(at(2026, 12, 15, 7), "appointment_before", cfg, tz, at(2026, 12, 10, 9))).toBe(at(2026, 12, 14, 20));
    // 1 de enero 9:00 → 5:00 → 31 de diciembre a las 20:00 (cambio de mes y año)
    expect(appointmentSendAt(at(2027, 1, 1, 9), "appointment_before", cfg, tz)).toBe(at(2026, 12, 31, 20));
  });
  it("reservada después de las 20:00 del día anterior: a las 8:00 de esa mañana", () => {
    expect(appointmentSendAt(at(2026, 12, 15, 9), "appointment_before", cfg, tz, at(2026, 12, 14, 21))).toBe(at(2026, 12, 15, 8));
  });
  it("sin la opción, o en otros disparadores, a su hora de siempre", () => {
    const plain = { offset_amount: 4, offset_unit: "hours" as const };
    expect(appointmentSendAt(at(2026, 12, 15, 7), "appointment_before", plain, tz)).toBe(at(2026, 12, 15, 3));
    expect(appointmentSendAt(at(2026, 12, 15, 7), "appointment_after", { ...cfg }, tz)).toBe(at(2026, 12, 15, 11));
  });
  it("respeta el cambio de horario (8 de marzo de 2026 en Los Ángeles)", () => {
    expect(appointmentSendAt(at(2026, 3, 9, 7), "appointment_before", cfg, tz)).toBe(at(2026, 3, 8, 20));
  });
  it("Today / Tomorrow según cuándo sale el mensaje", () => {
    const start = at(2026, 12, 15, 7);
    expect(relativeDayVars(start, at(2026, 12, 14, 20), tz)).toEqual({ "cita.dia_en": "Tomorrow", "cita.dia": "mañana" });
    expect(relativeDayVars(start, at(2026, 12, 15, 3), tz)).toEqual({ "cita.dia_en": "Today", "cita.dia": "hoy" });
    expect(relativeDayVars(start, at(2026, 12, 12, 9), tz)["cita.dia_en"]).toBe("Tuesday");
  });
});

