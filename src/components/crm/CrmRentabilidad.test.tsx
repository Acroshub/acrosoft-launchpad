import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import CrmRentabilidad from "./CrmRentabilidad";
import type { OperatingCostRow, SaleMargin } from "@/hooks/useProfitability";
import type { CrmSale } from "@/lib/supabase";

// jsdom no trae ResizeObserver y el Switch de Radix lo necesita.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

let costs: OperatingCostRow[] = [];
let sales: Partial<CrmSale>[] = [];
let margins: SaleMargin[] = [];
const saveMargin = vi.fn(async (_m: SaleMargin) => {});
const resetMargin = vi.fn(async (_id: string) => {});
const createCost = vi.fn(async (_r: OperatingCostRow) => {});
const updateCost = vi.fn(async (_r: Partial<OperatingCostRow>) => {});
const removeCost = vi.fn(async (_id: string) => {});

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/hooks/useCrmData", () => ({ useSales: () => ({ data: sales, isLoading: false }) }));
vi.mock("@/hooks/useProfitability", () => ({
  useOperatingCosts: () => ({ data: costs, isLoading: false }),
  useOperatingCostMutations: () => ({
    create: { mutateAsync: createCost }, update: { mutateAsync: updateCost }, remove: { mutateAsync: removeCost },
  }),
  useSaleMargins: () => ({ data: margins }),
  useSaveSaleMargin: () => ({ mutateAsync: saveMargin }),
  useResetSaleMargin: () => ({ mutateAsync: resetMargin }),
}));

const now = new Date();
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
const thisMonthKey = key(now);
const nextMonthKey = key(new Date(now.getFullYear(), now.getMonth() + 1, 1));
const prevMonthKey = key(new Date(now.getFullYear(), now.getMonth() - 1, 1));
const inThisMonth = (day: number) => new Date(now.getFullYear(), now.getMonth(), day, 12).toISOString();
const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15, 12).toISOString();

const sale = (p: Partial<CrmSale>): Partial<CrmSale> =>
  ({ id: "s", created_at: inThisMonth(5), amount: 0, currency: "USD", status: "confirmed", contact_name: "Cliente", service_name: null, ...p });
const cost = (p: Partial<OperatingCostRow>): OperatingCostRow =>
  ({ id: "c", name: "Costo", unit_cost: 0, units: 1, frequency: "monthly", currency: "USD", position: 10, created_at: "",
    start_month: "2020-01-01", end_month: null, ...p });

beforeEach(() => {
  localStorage.clear();
  costs = []; sales = []; margins = [];
  [saveMargin, resetMargin, createCost, updateCost, removeCost].forEach((f) => f.mockClear());
});

const metric = (label: string) => screen.getByText(label, { selector: "p" }).parentElement!;

describe("CrmRentabilidad", () => {
  it("trae las ventas confirmadas del mes y calcula el beneficio neto con costos mensuales y anuales", () => {
    costs = [
      cost({ id: "c1", name: "Licencias", unit_cost: 20, units: 3 }),
      cost({ id: "c2", name: "Dominio", unit_cost: 120, frequency: "annual" }),
    ];
    sales = [
      sale({ id: "s1", contact_name: "Ana", amount: 1000 }),
      sale({ id: "s2", contact_name: "Luis", amount: 500 }),
      sale({ id: "s3", contact_name: "Por revisar", amount: 900, status: "pending_review" }),
      sale({ id: "s4", contact_name: "Mes pasado", amount: 700, created_at: lastMonth }),
      sale({ id: "s5", contact_name: "En bolivianos", amount: 3000, currency: "BOB" }),
    ];
    margins = [{ sale_id: "s2", margin_type: "amount", margin: 400, note: "comisión" }];
    render(<CrmRentabilidad />);

    expect(screen.getByText("Ana")).toBeInTheDocument();
    expect(screen.queryByText("Por revisar")).not.toBeInTheDocument();
    expect(screen.queryByText("Mes pasado")).not.toBeInTheDocument();
    expect(screen.queryByText("En bolivianos")).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "BOB" })).not.toBeInTheDocument();
    expect(within(metric("Ventas")).getByText("$1500.00")).toBeInTheDocument();
    expect(within(metric("Te queda")).getByText("$1400.00")).toBeInTheDocument();
    // 20 × 3 + 120 / 12 = 70
    expect(within(metric("Costos")).getByText("−$70.00")).toBeInTheDocument();
    expect(within(metric("Beneficio neto")).getByText("$1330.00")).toBeInTheDocument();
  });

  it("ajusta lo que queda de una venta en el diálogo y guarda al pulsar Guardar", () => {
    sales = [sale({ id: "s1", contact_name: "Ana", amount: 200 })];
    render(<CrmRentabilidad />);
    fireEvent.click(screen.getByText("Ana"));
    const input = screen.getByLabelText("Te queda");
    expect(input).toHaveValue("100");
    fireEvent.change(input, { target: { value: "85,5" } });
    fireEvent.change(screen.getByPlaceholderText("Comisión, impuestos…"), { target: { value: " Stripe " } });
    expect(saveMargin).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(saveMargin).toHaveBeenCalledWith({ sale_id: "s1", margin_type: "pct", margin: 85.5, note: "Stripe" });
  });

  it("el % no pasa de 100 y al pasar a dinero mantiene lo que queda", () => {
    sales = [sale({ id: "s1", contact_name: "Ana", amount: 200 })];
    margins = [{ sale_id: "s1", margin_type: "pct", margin: 90, note: "" }];
    render(<CrmRentabilidad />);
    fireEvent.click(screen.getByText("Ana"));
    fireEvent.click(screen.getByRole("radio", { name: "$" }));
    expect(screen.getByLabelText("Te queda")).toHaveValue("180");
    fireEvent.click(screen.getByRole("radio", { name: "%" }));
    fireEvent.change(screen.getByLabelText("Te queda"), { target: { value: "140" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(saveMargin).toHaveBeenCalledWith({ sale_id: "s1", margin_type: "pct", margin: 100, note: "" });
  });

  it("una venta ajustada puede volver al 100 %", () => {
    sales = [sale({ id: "s1", contact_name: "Ana", amount: 200 })];
    margins = [{ sale_id: "s1", margin_type: "pct", margin: 90, note: "" }];
    render(<CrmRentabilidad />);
    fireEvent.click(screen.getByText("Ana"));
    fireEvent.click(screen.getByRole("button", { name: "Volver al 100 %" }));
    expect(resetMargin).toHaveBeenCalledWith("s1");
  });

  it("crea un costo: sin fecha de fin por defecto y empieza el mes que se mira", () => {
    render(<CrmRentabilidad />);
    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
    const save = screen.getByRole("button", { name: "Guardar" });
    expect(save).toBeDisabled();
    expect(screen.getByText("Sin fin")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Google Workspace"), { target: { value: "Dominio" } });
    fireEvent.change(screen.getByLabelText("Costo"), { target: { value: "120" } });
    fireEvent.click(screen.getByRole("radio", { name: "Anual" }));
    expect(screen.getByText("$10.00")).toBeInTheDocument();
    fireEvent.click(save);
    expect(createCost).toHaveBeenCalledWith(expect.objectContaining({
      name: "Dominio", unit_cost: 120, units: 1, frequency: "annual", currency: "USD",
      start_month: thisMonthKey, end_month: null,
    }));
  });

  it("los costos solo restan desde su mes de inicio y hasta su mes final", () => {
    costs = [
      cost({ id: "c1", name: "Vigente", unit_cost: 50, start_month: thisMonthKey }),
      cost({ id: "c2", name: "Nuevo", unit_cost: 30, start_month: nextMonthKey }),
      cost({ id: "c3", name: "Viejo", unit_cost: 20, end_month: prevMonthKey }),
    ];
    render(<CrmRentabilidad />);
    expect(within(metric("Costos")).getByText("−$50.00")).toBeInTheDocument();
    // Los que no cuentan este mes no aparecen
    expect(screen.getByText("Vigente")).toBeInTheDocument();
    expect(screen.queryByText("Nuevo")).not.toBeInTheDocument();
    expect(screen.queryByText("Viejo")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Mes siguiente" }));
    expect(within(metric("Costos")).getByText("−$80.00")).toBeInTheDocument();
    expect(screen.getByText("Nuevo")).toBeInTheDocument();
  });

  it("edita y elimina un costo desde su diálogo", () => {
    costs = [cost({ id: "c1", name: "Licencias", unit_cost: 20, units: 3 })];
    render(<CrmRentabilidad />);
    fireEvent.click(screen.getByText("Licencias"));
    fireEvent.change(screen.getByLabelText("Costo"), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(updateCost).toHaveBeenCalledWith(expect.objectContaining({ id: "c1", unit_cost: 25, units: 3 }));

    fireEvent.click(screen.getByText("Licencias"));
    fireEvent.click(screen.getByRole("button", { name: "Eliminar" }));
    expect(removeCost).toHaveBeenCalledWith("c1");
  });
});
