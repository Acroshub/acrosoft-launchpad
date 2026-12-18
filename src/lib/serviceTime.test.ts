import { describe, expect, it } from "vitest";
import { addMonthsIso, daysBetween, monthsBetween, serviceSortKey, serviceTime, todayIso, urgency } from "./serviceTime";

describe("fechas del servicio", () => {
  it("suma meses de calendario sin pasarse del mes", () => {
    expect(addMonthsIso("2026-12-15", 3)).toBe("2027-03-15");
    expect(addMonthsIso("2026-12-15", 12)).toBe("2027-12-15");
    expect(addMonthsIso("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsIso("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonthsIso("2026-11-30", 3)).toBe("2027-02-28");
  });

  it("reconoce cuántos meses exactos hay entre dos fechas", () => {
    expect(monthsBetween("2026-12-15", "2027-03-15")).toBe(3);
    expect(monthsBetween("2026-12-15", "2027-12-15")).toBe(12);
    expect(monthsBetween("2026-12-15", "2027-03-20")).toBeNull();
    expect(monthsBetween("2026-12-15", "2026-12-15")).toBeNull();
  });

  it("cuenta días enteros aunque cambie el horario de verano", () => {
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2); // EE. UU. adelanta la hora el 8 de marzo
    expect(daysBetween("2026-10-31", "2026-11-02")).toBe(2);
    expect(daysBetween("2026-12-18", "2026-12-17")).toBe(-1);
  });

  it("hoy en formato AAAA-MM-DD con la fecha local", () => {
    expect(todayIso(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("serviceTime", () => {
  const today = "2026-12-18";

  it("sin fecha de fin no hay barra", () => {
    expect(serviceTime("2026-12-01", null, today)).toEqual({ state: "open" });
  });

  it("a mitad del servicio queda la mitad de la barra", () => {
    expect(serviceTime("2026-12-08", "2026-12-28", today)).toEqual({ state: "running", left: 10, total: 20, fraction: 0.5 });
  });

  it("el día que empieza la barra va llena, y el día que vence ya casi no queda", () => {
    expect(serviceTime(today, "2027-03-18", today)).toMatchObject({ state: "running", fraction: 1 });
    expect(serviceTime("2026-11-18", today, today)).toMatchObject({ state: "running", left: 0, fraction: 0 });
  });

  it("vencido cuenta los días desde que se acabó", () => {
    expect(serviceTime("2026-09-01", "2026-12-15", today)).toEqual({ state: "expired", daysAgo: 3 });
  });

  it("si todavía no empieza, no se gasta nada", () => {
    expect(serviceTime("2026-12-25", "2027-03-25", today)).toEqual({ state: "upcoming", startsIn: 7 });
  });

  it("sin fecha de inicio cuenta desde hoy", () => {
    expect(serviceTime(null, "2026-12-28", today)).toMatchObject({ state: "running", left: 10, fraction: 1 });
  });
});

describe("urgency y orden", () => {
  const today = "2026-12-18";
  const at = (start: string, end: string) => serviceTime(start, end, today);

  it("verde con tiempo, ámbar al acercarse, rojo al final o vencido", () => {
    expect(urgency(at("2026-12-01", "2027-03-01"))).toBe("ok");
    expect(urgency(at("2026-11-18", "2027-01-01"))).toBe("soon");   // 14 días
    expect(urgency(at("2026-11-18", "2026-12-23"))).toBe("urgent"); // 5 días
    expect(urgency(at("2026-01-01", "2026-12-01"))).toBe("urgent"); // vencido
    expect(urgency({ state: "open" })).toBe("ok");
  });

  it("un servicio largo que ya casi acaba (poca fracción) también avisa", () => {
    expect(urgency(at("2026-01-01", "2027-01-10"))).toBe("urgent"); // 23 de 374 días
  });

  it("ordena: vencidos, los que vencen antes, los que aún no empiezan y al final los sin fin", () => {
    const list = [
      { n: "abierto", t: serviceTime("2026-12-01", null, today) },
      { n: "lejos", t: at("2026-12-01", "2027-06-01") },
      { n: "vencido", t: at("2026-06-01", "2026-12-10") },
      { n: "pronto", t: at("2026-12-01", "2026-12-25") },
      { n: "futuro", t: at("2027-01-01", "2027-04-01") },
    ];
    expect(list.sort((a, b) => serviceSortKey(a.t) - serviceSortKey(b.t)).map((x) => x.n)).toEqual(["vencido", "pronto", "lejos", "futuro", "abierto"]);
  });
});
