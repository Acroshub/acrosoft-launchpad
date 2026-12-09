// Cálculos de la calculadora de rentabilidad (sección Rentabilidad, solo superadmin).

export type CostFrequency = "monthly" | "annual";
export type MarginType = "pct" | "amount";

export interface OperatingCost {
  id: string;
  name: string;
  /** Lo que cuesta una unidad, en el periodo de `frequency` */
  unit_cost: number;
  units: number;
  frequency: CostFrequency;
  currency: string;
  /** Primer mes en que cuenta (YYYY-MM-01) */
  start_month: string;
  /** Último mes en que cuenta (YYYY-MM-01); null = sigue */
  end_month: string | null;
}

/** ¿El costo cuenta en ese mes? */
export const costActiveIn = (c: Pick<OperatingCost, "start_month" | "end_month">, month: string) =>
  c.start_month <= month && (!c.end_month || month <= c.end_month);

/** Una venta del registro (crm_sales) con el margen que se le puso en Rentabilidad. */
export interface ProfitSale {
  id: string;
  amount: number;
  /** % del monto o lo que queda en dinero */
  margin_type: MarginType;
  margin: number;
}

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const round2 = (v: number) => Math.round(v * 100) / 100;

/** Sin margen guardado, la venta cuenta entera (100 %). */
export const DEFAULT_MARGIN = { margin_type: "pct" as MarginType, margin: 100 };

/** Lo que cuesta al mes: unidades × costo, y si es anual, entre 12. */
export const monthlyCost = (c: Pick<OperatingCost, "unit_cost" | "units" | "frequency">) =>
  (n(c.unit_cost) * n(c.units)) / (c.frequency === "annual" ? 12 : 1);

export const saleRevenue = (s: Pick<ProfitSale, "amount">) => n(s.amount);

/** Lo que realmente queda de la venta. */
export const saleProfit = (s: Pick<ProfitSale, "amount" | "margin_type" | "margin">) =>
  s.margin_type === "amount" ? n(s.margin) : (n(s.amount) * n(s.margin)) / 100;

export interface ProfitSummary {
  revenue: number;
  grossProfit: number;
  operatingCosts: number;
  netProfit: number;
  /** Beneficio neto ÷ ingresos, en %. null si no hubo ingresos. */
  netMarginPct: number | null;
  /** Margen promedio de las ventas del mes, en %. null si no hubo ingresos. */
  avgMarginPct: number | null;
  /** Ventas que harían falta al mes para cubrir los costos con el margen promedio. null si no se puede saber. */
  breakEvenRevenue: number | null;
}

export function summarize(costs: OperatingCost[], sales: ProfitSale[]): ProfitSummary {
  const revenue = sales.reduce((t, s) => t + saleRevenue(s), 0);
  const grossProfit = sales.reduce((t, s) => t + saleProfit(s), 0);
  const operatingCosts = costs.reduce((t, c) => t + monthlyCost(c), 0);
  const netProfit = grossProfit - operatingCosts;
  const avgMargin = revenue > 0 ? grossProfit / revenue : null;
  return {
    revenue: round2(revenue),
    grossProfit: round2(grossProfit),
    operatingCosts: round2(operatingCosts),
    netProfit: round2(netProfit),
    netMarginPct: revenue > 0 ? round2((netProfit / revenue) * 100) : null,
    avgMarginPct: avgMargin === null ? null : round2(avgMargin * 100),
    breakEvenRevenue: avgMargin && avgMargin > 0 ? round2(operatingCosts / avgMargin) : null,
  };
}

/** "2026-12-01" del mes de la fecha dada (hora local). */
export const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;

/** Suma (o resta) meses a una clave YYYY-MM-01. */
export const shiftMonth = (key: string, delta: number) => {
  const [y, m] = key.split("-").map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
};

export const monthLabel = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("es", { month: "long", year: "numeric" });
};

/** Ventas del registro que cuentan en un mes: confirmadas (no por revisar ni rechazadas), de esa moneda. */
export const salesOfMonth = <S extends { created_at: string; status?: string | null; currency?: string | null }>(
  sales: S[], month: string, currency: string,
) =>
  sales.filter((s) => s.status !== "pending_review" && s.status !== "rejected"
    && (s.currency ?? "USD").toUpperCase() === currency
    && monthKey(new Date(s.created_at)) === month);

/** Número escrito por la persona ("85,5" → 85.5); nunca negativo. */
export const parseNum = (v: string) => Math.max(0, Number(v.replace(",", ".")) || 0);
/** Para mostrar en un input: sin ceros de más ni más de 2 decimales. */
export const fmtNum = (v: number) => String(Math.round(v * 100) / 100);
