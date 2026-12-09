import { describe, it, expect } from "vitest";
import {
  renderTemplate, templateVariables, stepAt, nextPath, branchPath, flattenSteps, evaluateCondition,
  wallClockToUtc, localDate, nextTimeOccurrence, waitUntil, weeklySlotDue, appointmentOffsetMinutes,
  validateAutomation, variablesFor, type Step,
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
  it("turno semanal: una vez, dentro del margen y no antes de activarse", () => {
    const cfg = { days: [3], time: "09:00", timezone: tz };
    const at = Date.parse("2026-12-09T13:00:00Z");
    expect(weeklySlotDue(at - 60_000, cfg, 0)).toBeNull();
    expect(weeklySlotDue(at + 60_000, cfg, 0)).toEqual({ key: "2026-12-09", at });
    expect(weeklySlotDue(at + 31 * 60_000, cfg, 0)).toBeNull();
    expect(weeklySlotDue(at + 60_000, cfg, at + 1)).toBeNull();
    expect(weeklySlotDue(at + 60_000, { ...cfg, days: [1] }, 0)).toBeNull();
  });
  it("desfase de antes/después de la cita", () => {
    expect(appointmentOffsetMinutes("appointment_before", { offset_amount: 2, offset_unit: "hours" })).toBe(-120);
    expect(appointmentOffsetMinutes("appointment_after", { offset_amount: 1, offset_unit: "days" })).toBe(1440);
  });
});

describe("validación", () => {
  it("pide disparador y acción", () => {
    const p = validateAutomation({ trigger_type: null, trigger_config: {}, steps: [] });
    expect(p).toContain("Elige un disparador.");
    expect(p.some((x) => x.includes("al menos una acción"))).toBe(true);
  });
  it("una automatización completa no tiene problemas", () => {
    expect(validateAutomation({
      trigger_type: "form_submitted", trigger_config: {},
      steps: [{ id: "p", type: "push", to: ["superadmin"], title: "Nuevo", body: "" }],
    })).toEqual([]);
  });
  it("revisa acciones dentro de las ramas", () => {
    const p = validateAutomation({
      trigger_type: "form_submitted", trigger_config: {},
      steps: [{ id: "c", type: "condition", match: "all", rules: [{ field: "a", op: "not_empty" }], yes: [{ id: "e", type: "email", to: "custom", subject: "", body: "" }], no: [] }],
    });
    expect(p.some((x) => x.includes("email"))).toBe(true);
  });
});

describe("variables por disparador", () => {
  it("una cita trae variables de cita y no de venta", () => {
    const keys = variablesFor("appointment_booked").map((v) => v.key);
    expect(keys).toContain("cita.fecha_hora");
    expect(keys).not.toContain("venta.monto");
  });
});
