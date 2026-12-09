import { describe, expect, it } from "vitest";
import { costActiveIn, monthKey, monthlyCost, saleProfit, saleRevenue, salesOfMonth, shiftMonth, summarize, type OperatingCost, type ProfitSale } from "./profitability";

const cost = (p: Partial<OperatingCost>): OperatingCost =>
  ({ id: "c", name: "x", unit_cost: 0, units: 1, frequency: "monthly", currency: "USD", start_month: "2026-01-01", end_month: null, ...p });
const sale = (p: Partial<ProfitSale>): ProfitSale =>
  ({ id: "s", amount: 0, margin_type: "pct", margin: 0, ...p });

describe("rentabilidad", () => {
  it("costo mensual: unidades × costo, y el anual entre 12", () => {
    expect(monthlyCost(cost({ unit_cost: 20, units: 3 }))).toBe(60);
    expect(monthlyCost(cost({ unit_cost: 120, units: 2, frequency: "annual" }))).toBe(20);
  });

  it("beneficio por venta con % o con lo que queda en dinero", () => {
    expect(saleRevenue(sale({ amount: 500 }))).toBe(500);
    expect(saleProfit(sale({ amount: 500, margin: 40 }))).toBe(200);
    expect(saleProfit(sale({ amount: 500, margin_type: "amount", margin: 430 }))).toBe(430);
  });

  it("resumen del mes: beneficio neto, margen y punto de equilibrio", () => {
    const s = summarize(
      [cost({ unit_cost: 100 }), cost({ unit_cost: 1200, frequency: "annual" })],
      [sale({ amount: 1000, margin: 50 }), sale({ amount: 1000, margin: 50 }), sale({ amount: 500, margin_type: "amount", margin: 100 })],
    );
    expect(s).toEqual({
      revenue: 2500, grossProfit: 1100, operatingCosts: 200, netProfit: 900,
      netMarginPct: 36, avgMarginPct: 44, breakEvenRevenue: 454.55,
    });
  });

  it("sin ventas: pérdida igual a los costos y sin porcentajes", () => {
    const s = summarize([cost({ unit_cost: 50 })], []);
    expect(s.netProfit).toBe(-50);
    expect(s.netMarginPct).toBeNull();
    expect(s.breakEvenRevenue).toBeNull();
  });

  it("meses: clave y desplazamiento cruzando el año", () => {
    expect(monthKey(new Date(2026, 11, 9))).toBe("2026-12-01");
    expect(shiftMonth("2026-12-01", 1)).toBe("2027-01-01");
    expect(shiftMonth("2026-01-01", -1)).toBe("2025-12-01");
  });
});

describe("salesOfMonth", () => {
  it("toma las confirmadas del mes y la moneda, y deja fuera las por revisar y rechazadas", () => {
    const at = (d: Date) => d.toISOString();
    const rows = [
      { id: "a", created_at: at(new Date(2026, 11, 3, 10)), status: "confirmed", currency: "USD" },
      { id: "b", created_at: at(new Date(2026, 11, 20, 10)), status: "pending_review", currency: "USD" },
      { id: "c", created_at: at(new Date(2026, 11, 21, 10)), status: "rejected", currency: "USD" },
      { id: "d", created_at: at(new Date(2026, 11, 22, 10)), status: "confirmed", currency: "BOB" },
      { id: "e", created_at: at(new Date(2026, 10, 30, 10)), status: "confirmed", currency: "USD" },
      { id: "f", created_at: at(new Date(2026, 11, 31, 23)), status: null, currency: null },
    ];
    expect(salesOfMonth(rows, "2026-12-01", "USD").map((s) => s.id)).toEqual(["a", "f"]);
  });
});

describe("costActiveIn", () => {
  it("cuenta desde su mes de inicio y hasta su mes final, ambos incluidos", () => {
    const c = cost({ start_month: "2026-10-01", end_month: "2026-12-01" });
    expect(costActiveIn(c, "2026-09-01")).toBe(false);
    expect(costActiveIn(c, "2026-10-01")).toBe(true);
    expect(costActiveIn(c, "2026-12-01")).toBe(true);
    expect(costActiveIn(c, "2027-01-01")).toBe(false);
    expect(costActiveIn(cost({ start_month: "2026-10-01" }), "2030-05-01")).toBe(true);
  });
});
