import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  OWNER_TOOLS, addDays, buildOwnerContext, findConflicts, formatSlotEs, isValidDate, isValidTime, localDate, looksLikePhone,
  safeLike, slotStartMs, toWhatsAppText, formatEarlier, splitHistory,
} from "./owner-assistant-core.ts";

const slot = (id: string, date: string, hour: number, minute = 0, duration_min = 60, calendar_id = "c1") =>
  ({ id, date, hour, minute, duration_min, calendar_id });

Deno.test("choques: se pisan solo citas del mismo día y calendario, sin contar la propia", () => {
  const others = [slot("a", "2026-12-22", 9), slot("b", "2026-12-22", 11, 30), slot("c", "2026-12-23", 10), slot("d", "2026-12-22", 10, 0, 60, "c2")];
  const target = { date: "2026-12-22", hour: 10, minute: 0, duration_min: 60, calendar_id: "c1" };
  assertEquals(findConflicts(target, others).map((x) => x.id), []); // 9-10 y 11:30 no tocan 10-11
  assertEquals(findConflicts({ ...target, minute: 45 }, others).map((x) => x.id), ["b"]); // 10:45-11:45 pisa 11:30
  assertEquals(findConflicts({ ...target, hour: 9, minute: 30 }, others).map((x) => x.id), ["a"]);
  assertEquals(findConflicts({ ...target, hour: 9, ignoreId: "a" }, others).map((x) => x.id), []);
});

Deno.test("fechas: validación y aritmética de calendario", () => {
  assert(isValidDate("2026-12-31"));
  assert(!isValidDate("2026-02-30"));
  assert(!isValidDate("31/12/2026"));
  assert(isValidTime(0, 0) && isValidTime(23, 59));
  assert(!isValidTime(24, 0) && !isValidTime(9, 60) && !isValidTime(9.5, 0));
  assertEquals(addDays("2026-12-30", 3), "2027-01-02");
  assertEquals(addDays("2027-03-01", -1), "2027-02-28");
});

Deno.test("la hora de la cita es la de la zona del calendario", () => {
  // 9:00 en Nueva York (EST, UTC-5) = 14:00 UTC
  assertEquals(new Date(slotStartMs({ date: "2026-12-22", hour: 9, minute: 0 }, "America/New_York")).toISOString(), "2026-12-22T14:00:00.000Z");
  assertEquals(formatSlotEs({ date: "2026-12-22", hour: 14, minute: 30 }, "America/New_York"), "martes, 22 de diciembre, 2:30 PM");
  // 23:30 UTC del 21 ya es 22 en ninguna parte de EE. UU.: sigue siendo 21 en Nueva York
  assertEquals(localDate(Date.parse("2026-12-21T23:30:00Z"), "America/New_York"), "2026-12-21");
});

Deno.test("el contexto trae la tabla de días con el día de la semana correcto", () => {
  const text = buildOwnerContext({
    businessName: "Elyer Home Services LLC", ownerName: "Elyer", tz: "America/New_York",
    nowMs: Date.parse("2026-12-21T20:00:00Z"), calendars: [{ id: "c1", name: "Book", timezone: "America/New_York", duration_min: 60 }],
    upcoming: ["[cita x] martes, 22 de diciembre, 9:00 AM · Mimi"], notices: ["NUEVO Estimado Confirmado: Mimi"],
  });
  assert(text.includes("hoy lunes = 2026-12-21"));
  assert(text.includes("mañana martes = 2026-12-22"));
  assert(text.includes("jueves = 2026-12-24"));
  assert(text.includes("[cita x]") && text.includes("NUEVO Estimado Confirmado"));
});

Deno.test("búsquedas: teléfono vs. nombre, y sin comodines que rompan el filtro", () => {
  assert(looksLikePhone("(614) 887-4042"));
  assert(looksLikePhone("+1 614 887 4042"));
  assert(!looksLikePhone("Mimi"));
  assert(!looksLikePhone("casa 12"));
  assertEquals(safeLike("Ana,name.eq.x)%"), "Ana name.eq.x");
});

Deno.test("respuesta apta para WhatsApp", () => {
  assertEquals(toWhatsAppText("## Listo\n\n\n**Mimi** quedó el *jueves*"), "Listo\n\n*Mimi* quedó el *jueves*");
  assert(toWhatsAppText("x".repeat(5000)).length <= 4000);
});

Deno.test("las acciones que cambian datos piden confirmación explícita", () => {
  for (const name of ["reprogramar_cita", "cancelar_cita", "agendar_cita"]) {
    const tool = OWNER_TOOLS.find((t) => t.name === name)!;
    assert(tool.input_schema.required.includes("confirmado"), name);
  }
});

const msg = (created_at: string, role: string, content: string, origin: string | null = null) =>
  ({ created_at, role, content, origin, media_type: null });

Deno.test("un silencio de más de 12 h abre conversación nueva y los avisos quedan como referencia", () => {
  const rows = [
    msg("2026-12-22T12:26:00Z", "user", "recuérdale a Mimi"),
    msg("2026-12-22T12:27:00Z", "assistant", "No puedo escribirle"),
    msg("2026-12-25T01:11:00Z", "assistant", "NUEVO Estimado", "automation"),
    msg("2026-12-26T03:33:00Z", "user", "mueve la de Khalil"),
    msg("2026-12-26T03:34:00Z", "assistant", "¿Lo confirmo?"),
    msg("2026-12-26T03:35:00Z", "user", "sí"),
  ];
  const { current, earlier } = splitHistory(rows);
  assertEquals(current.map((m) => m.content), ["mueve la de Khalil", "¿Lo confirmo?", "sí"]);
  assertEquals(earlier.map((m) => m.content), ["recuérdale a Mimi", "No puedo escribirle", "NUEVO Estimado"]);
  const last = formatEarlier(earlier, "America/New_York")[2];
  assert(last.startsWith("[jueves, 24 de diciembre, 20:11") && last.endsWith("] Aviso automático: NUEVO Estimado"), last);
  assertEquals(splitHistory([]), { current: [], earlier: [] });
});
