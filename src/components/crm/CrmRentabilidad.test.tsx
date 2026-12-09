import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import CrmRentabilidad from "./CrmRentabilidad";
import type { OperatingCostRow, SaleMargin } from "@/hooks/useProfitability";
import type { CrmSale } from "@/lib/supabase";

let costs: OperatingCostRow[] = [];
let sales: Partial<CrmSale>[] = [];
let margins: SaleMargin[] = [];
const saveMargin = vi.fn(async (_m: SaleMargin) => {});
const resetMargin = vi.fn(async (_id: string) => {});
const noop = { mutateAsync: vi.fn(async () => {}) };

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/hooks/useCrmData", () => ({ useSales: () => ({ data: sales, isLoading: false }) }));
vi.mock("@/hooks/useProfitability", () => ({
  useOperatingCosts: () => ({ data: costs, isLoading: false }),
  useOperatingCostMutations: () => ({ create: noop, update: noop, remove: noop }),
  useSaleMargins: () => ({ data: margins }),
  useSaveSaleMargin: () => ({ mutateAsync: saveMargin }),
  useResetSaleMargin: () => ({ mutateAsync: resetMargin }),
}));

const now = new Date();
const inThisMonth = (day: number) => new Date(now.getFullYear(), now.getMonth(), day, 12).toISOString();
const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15, 12).toISOString();
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
const thisMonthKey = key(now);
const nextMonthKey = key(new Date(now.getFullYear(), now.getMonth() + 1, 1));
const prevMonthKey = key(new Date(now.getFullYear(), now.getMonth() - 1, 1));

const sale = (p: Partial<CrmSale>): Partial<CrmSale> =>
  ({ id: "s", created_at: inThisMonth(5), amount: 0, currency: "USD", status: "confirmed", contact_name: "Cliente", service_name: null, ...p });
const cost = (p: Partial<OperatingCostRow>): OperatingCostRow =>
  ({ id: "c", name: "", unit_cost: 0, units: 1, frequency: "monthly", currency: "USD", position: 10, created_at: "",
    start_month: "2020-01-01", end_month: null, ...p });

beforeEach(() => {
  localStorage.clear();
  costs = []; sales = []; margins = [];
  saveMargin.mockClear(); resetMargin.mockClear();
});

const card = (label: string) => screen.getByText(label, { selector: "p" }).parentElement!;

describe("CrmRentabilidad", () => {
  it("trae las ventas confirmadas del mes y calcula el beneficio neto con costos mensuales y anuales", () => {
    costs = [
      cost({ id: "c1", name: "Licencias", unit_cost: 20, units: 3 }),
      cost({ id: "c2", name: "Dominio", unit_cost: 120, frequency: "annual" }),
      cost({ id: "c3", name: "En bolivianos", unit_cost: 999, currency: "BOB" }),
    ];
    sales = [
      sale({ id: "s1", contact_name: "Ana", amount: 1000 }),                       // sin ajustar → 100 %
      sale({ id: "s2", contact_name: "Luis", amount: 500 }),                       // ajustada a $400
      sale({ id: "s3", contact_name: "Por revisar", amount: 900, status: "pending_review" }),
      sale({ id: "s4", contact_name: "Mes pasado", amount: 700, created_at: lastMonth }),
    ];
    margins = [{ sale_id: "s2", margin_type: "amount", margin: 400, note: "comisión" }];
    render(<CrmRentabilidad />);

    expect(screen.getByText("Ana")).toBeInTheDocument();
    expect(screen.queryByText("Por revisar")).not.toBeInTheDocument();
    expect(screen.queryByText("Mes pasado")).not.toBeInTheDocument();
    expect(within(card("Ventas del mes")).getByText("$1500.00")).toBeInTheDocument();
    expect(within(card("Beneficio de las ventas")).getByText("$1400.00")).toBeInTheDocument();
    // 20 × 3 + 120 / 12 = 70 (el costo en BOB no entra en USD)
    expect(within(card("Costos operativos")).getByText("$70.00")).toBeInTheDocument();
    expect(within(card("Beneficio neto")).getByText("$1330.00")).toBeInTheDocument();
  });

  it("guarda lo que queda de una venta (el % no pasa de 100)", () => {
    sales = [sale({ id: "s1", amount: 200 })];
    render(<CrmRentabilidad />);
    const input = screen.getByLabelText("Te queda");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "140" } });
    fireEvent.blur(input);
    expect(saveMargin).toHaveBeenCalledWith({ sale_id: "s1", margin_type: "pct", margin: 100, note: "" });

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "85,5" } });
    fireEvent.blur(input);
    expect(saveMargin).toHaveBeenLastCalledWith({ sale_id: "s1", margin_type: "pct", margin: 85.5, note: "" });
  });

  it("al pasar de % a dinero mantiene lo que queda", () => {
    sales = [sale({ id: "s1", amount: 200 })];
    margins = [{ sale_id: "s1", margin_type: "pct", margin: 90, note: "" }];
    render(<CrmRentabilidad />);
    fireEvent.click(screen.getByRole("button", { name: "$" }));
    expect(saveMargin).toHaveBeenCalledWith({ sale_id: "s1", margin_type: "amount", margin: 180, note: "" });
  });

  it("una venta ajustada puede volver al 100 %", () => {
    sales = [sale({ id: "s1", amount: 200 })];
    margins = [{ sale_id: "s1", margin_type: "pct", margin: 90, note: "" }];
    render(<CrmRentabilidad />);
    fireEvent.click(screen.getByRole("button", { name: "Volver al 100 %" }));
    expect(resetMargin).toHaveBeenCalledWith("s1");
  });

  it("los costos solo restan desde su mes de inicio y hasta su mes final", () => {
    costs = [
      cost({ id: "c1", name: "Vigente", unit_cost: 50, start_month: thisMonthKey }),
      cost({ id: "c2", name: "Empieza el mes que viene", unit_cost: 30, start_month: nextMonthKey }),
      cost({ id: "c3", name: "Terminó el mes pasado", unit_cost: 20, start_month: "2020-01-01", end_month: prevMonthKey }),
    ];
    render(<CrmRentabilidad />);
    expect(within(card("Costos operativos")).getByText("$50.00")).toBeInTheDocument();
    expect(screen.getAllByText(/^No cuenta en /)).toHaveLength(2);

    // El mes siguiente ya cuenta el que empieza entonces
    fireEvent.click(screen.getByRole("button", { name: "Mes siguiente" }));
    expect(within(card("Costos operativos")).getByText("$80.00")).toBeInTheDocument();
  });
});
