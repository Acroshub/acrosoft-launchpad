import { describe, expect, it } from "vitest";
import { duration, lineAmount, normalizePaymentUrl, paymentMessage, rateYears, summarizeWork, type WorkLine } from "./workStatement";

const line = (p: Partial<WorkLine>): WorkLine => ({
  work_date: "2026-03-01", job: "Ciclos Todoist", description: "", kind: "normal", minutes: 60, amount: null, ...p,
});
const rates = [
  { year: 2025, normal_rate: 10, overtime_rate: 15 },
  { year: 2026, normal_rate: 12, overtime_rate: 18 },
];

describe("workStatement", () => {
  it("usa la tarifa del año y del tipo de cada trabajo", () => {
    expect(lineAmount(line({ work_date: "2025-12-31", minutes: 90 }), rates)).toBe(15);
    expect(lineAmount(line({ work_date: "2026-01-01", minutes: 90, kind: "overtime" }), rates)).toBe(27);
  });

  it("suma horas, proyectos y total", () => {
    const s = summarizeWork([
      line({ work_date: "2025-05-01", minutes: 120 }), line({ minutes: 30 }), line({ kind: "overtime", minutes: 60 }),
      line({ kind: "project", minutes: null, amount: 250.5 }), line({ kind: "project", minutes: null, amount: 100 }),
    ], rates);
    expect(s).toMatchObject({ minutes: 210, hoursTotal: 44, projectsTotal: 350.5, total: 394.5, missingRates: [] });
  });

  it("no pierde centavos: tres veces 20 min a $10 son $10", () => {
    const e = line({ work_date: "2025-01-02", minutes: 20 });
    expect(summarizeWork([e, e, e], rates).total).toBe(10);
  });

  it("avisa de la tarifa que falta en vez de contarla como cero sin decirlo", () => {
    const e = line({ work_date: "2027-01-02" });
    expect(lineAmount(e, rates)).toBeNull();
    expect(summarizeWork([e], rates).missingRates).toHaveLength(1);
  });

  it("ofrece 2026 y 2027, y los años que vayan llegando", () => {
    expect(rateYears([], [], new Date(2026, 11, 24))).toEqual([2026, 2027]);
    expect(rateYears([line({ work_date: "2025-05-01" })], rates, new Date(2026, 11, 24))).toEqual([2026, 2027]);
    expect(rateYears([], [], new Date(2028, 0, 1))).toEqual([2026, 2027, 2028]);
  });

  it("arma el mensaje con el total y la suma de Wispr", () => {
    expect(paymentMessage("https://x.com/l", 1230.5)).toBe(`Hola Jose. Aqui te envio los detalles de trabajo del último mes:

https://x.com/l

Total trabajado: $1,230.50
Pago Wispr: $15
Pago Bonos Opcionales: Monto a decisión de José
Bono 1: $…
Bono 2: $…
Bono 3: $…

*👉 Total sin bonos: $1,245.50*

Para pagar: Podrás encontrar un botón de pago en el link que te compartí arriba`);
  });

  it("formatea duraciones", () => {
    expect([duration(0), duration(45), duration(60), duration(150)]).toEqual(["0 min", "45 min", "1 h", "2 h 30 min"]);
  });

  it("solo acepta links web como link de pago", () => {
    expect(normalizePaymentUrl("paypal.me/x")).toBe("https://paypal.me/x");
    expect(normalizePaymentUrl("javascript:alert(1)")).toBeNull();
    expect(normalizePaymentUrl("hola")).toBeNull();
  });
});
