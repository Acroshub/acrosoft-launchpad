import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { flattenSteps, validateAutomation } from "./automation-core.ts";
import { createSaasAutomations, isTreeBusiness, saasDefaultAutomations } from "./saas-automations.ts";

const templates = { newAppointment: "tpl-new", dailyAgenda: "tpl-daily" };
const smsTexts = (list: ReturnType<typeof saasDefaultAutomations>) =>
  list.flatMap((a) => flattenSteps(a.steps)).flatMap((s) => (s.type === "sms" ? [s.text] : []));

Deno.test("las 5 automatizaciones quedan completas y listas para activarse", () => {
  const list = saasDefaultAutomations({ businessName: "Geo tree service", templates });
  assertEquals(list.map((a) => a.name), [
    "Aviso de nueva cita al superadmin", "Recordatorio SMS 4 horas antes del estimado",
    "SMS al contacto: cita reprogramada", "SMS al contacto: cita cancelada", "Recordatorio diario de citas (6 am)",
  ]);
  for (const a of list) assertEquals(validateAutomation(a), [], a.name);
});

Deno.test("los SMS hablan de Tree Services solo si el negocio es de árboles", () => {
  for (const t of smsTexts(saasDefaultAutomations({ businessName: "Geo tree service" }))) assert(t.includes("Free Estimate for Tree Services with"));
  for (const t of smsTexts(saasDefaultAutomations({ businessName: "Elyer Home Services LLC", services: ["Painting"] }))) {
    assert(t.includes("Free Estimate with") && !t.includes("Tree"));
  }
  assert(isTreeBusiness("Ramírez LLC", ["Poda de árboles"]));
  assert(!isTreeBusiness("Street Paving"));
});

Deno.test("WhatsApp al dueño con las plantillas; sin plantilla aprobada ese paso no se crea", () => {
  const withTpl = saasDefaultAutomations({ businessName: "X Trees", templates }).flatMap((a) => flattenSteps(a.steps));
  const wa = withTpl.filter((s) => s.type === "whatsapp");
  assertEquals(wa.map((s) => s.type === "whatsapp" && [s.to, s.template_id]), [["owner", "tpl-new"], ["owner", "tpl-daily"]]);
  const without = saasDefaultAutomations({ businessName: "X Trees" }).flatMap((a) => flattenSteps(a.steps));
  assertEquals(without.filter((s) => s.type === "whatsapp").length, 0);
});

Deno.test("el recordatorio SMS sale 4 horas antes, nunca de madrugada, y dice Today o Tomorrow", () => {
  const reminder = saasDefaultAutomations({ businessName: "Geo tree service" })[1];
  assertEquals(reminder.triggers[0].config, { offset_amount: 4, offset_unit: "hours", quiet_before: "08:00", quiet_send_at: "20:00" });
  const sms = reminder.steps[0];
  assert(sms.type === "sms" && sms.text.includes("is scheduled for {{cita.dia_en}}, {{cita.fecha_hora_en}}."));
});

Deno.test("el resumen de las 6 am no manda nada si no hay citas", () => {
  const daily = saasDefaultAutomations({ businessName: "X", templates }).find((a) => a.triggers[0].type === "schedule")!;
  const cond = daily.steps[0];
  assert(cond.type === "condition");
  assertEquals(cond.rules, [{ field: "agenda.total", op: "gt", value: "0" }]);
  assertEquals(cond.no, []);
  assertEquals(daily.triggers[0].config, { repeat: "daily", time: "06:00" });
});

function fakeDb(existing: string[]) {
  const inserted: Record<string, unknown>[] = [];
  // deno-lint-ignore no-explicit-any
  const query = (table: string): any => {
    const q: any = {
      select: () => q, eq: () => q, in: () => q,
      insert: (rows: Record<string, unknown>[]) => { inserted.push(...rows); return Promise.resolve({ error: null }); },
      then: (resolve: (v: unknown) => unknown) => resolve({
        data: table === "crm_wa_templates"
          ? [{ id: "tpl-new", name: "nuevo_estimado_confirmado" }, { id: "tpl-daily", name: "recordatorio_citas_de_hoy" }]
          : existing.map((name) => ({ name })),
        error: null,
      }),
    };
    return q;
  };
  return { client: { from: query }, inserted };
}

Deno.test("crea las que faltan, activas, sin duplicar", async () => {
  const { client, inserted } = fakeDb(["Recordatorio SMS 4 horas antes del estimado"]);
  const n = await createSaasAutomations(client, { userId: "u1", adminUserId: "admin", businessName: "Geo tree service" });
  assertEquals(n, 4);
  assertEquals(inserted.map((r) => [r.user_id, r.status]), Array(4).fill(["u1", "active"]));
  assert(inserted.every((r) => typeof r.activated_at === "string"));
  assertEquals((await createSaasAutomations(fakeDb([
    "Aviso de nueva cita al superadmin", "Recordatorio SMS 4 horas antes del estimado", "Recordatorio diario de citas (6 am)",
    "SMS al contacto: cita reprogramada", "SMS al contacto: cita cancelada",
  ]).client, { userId: "u1", adminUserId: "admin", businessName: "X" })), 0);
});

Deno.test("reprogramar o cancelar una cita le avisa al contacto por SMS con la hora de la cita", () => {
  const list = saasDefaultAutomations({ businessName: "Elyer Home Services LLC" });
  const byTrigger = (t: string) => list.find((a) => a.triggers[0].type === t)!;
  const text = (t: string) => flattenSteps(byTrigger(t).steps).map((s) => (s.type === "sms" ? s.text : "")).join("");
  assert(text("appointment_rescheduled").includes("has been rescheduled to {{cita.fecha_hora_en}}"));
  assert(text("appointment_cancelled").includes("scheduled for {{cita.fecha_hora_en}} has been cancelled"));
  for (const t of ["appointment_rescheduled", "appointment_cancelled"]) {
    assertEquals(flattenSteps(byTrigger(t).steps).map((s) => s.type === "sms" && s.to), ["contact"]);
  }
});
