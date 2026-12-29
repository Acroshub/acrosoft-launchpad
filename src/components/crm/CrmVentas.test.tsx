import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import CrmVentas from "./CrmVentas";
import { addInterval } from "@/lib/renewals";
import { toDateKey } from "@/components/crm/DateRangePicker";

// jsdom no trae ResizeObserver y la gráfica lo necesita.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const create = vi.fn().mockResolvedValue({});
const update = vi.fn().mockResolvedValue({});
const nextMonth = toDateKey(addInterval(new Date(), "mensual"));
const daysFromNow = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return toDateKey(d); };
const now = new Date().toISOString();
const sale = (id: string, extra: Record<string, unknown>) => ({
  id, created_at: now, status: "confirmed", type: "initial", notes: null, contact_id: null, service_id: null, ...extra,
});
let sales: unknown[] = [];

vi.mock("@/hooks/useCrmData", () => ({
  useContacts: () => ({ data: [{ id: "c1", name: "Ana" }] }),
  useServices: () => ({ data: [{ id: "s1", name: "Marketing", price: 1000, currency: "USD", is_recurring: true, recurring_price: 500, recurring_currency: "BOB", recurring_interval: "mensual" }] }),
  useSales: () => ({ data: sales, isLoading: false }),
  useCreateSale: () => ({ mutateAsync: create, isPending: false }),
  useUpdateSale: () => ({ mutateAsync: update, isPending: false }),
  useDeleteSale: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
let margins: unknown[] = [];
vi.mock("@/hooks/useFinanceAccess", () => ({
  useFinanceAccess: () => ({ ventas: true, rentabilidad: true, expandlogy: true }),
}));
vi.mock("@/hooks/useProfitability", () => ({
  useSaleMargins: () => ({ data: margins }),
  useSaveSaleMargin: () => ({ mutateAsync: vi.fn() }),
  useResetSaleMargin: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@/components/crm/ContactPicker", () => ({
  default: ({ onChange }: { onChange: (id: string) => void }) => <button onClick={() => onChange("c1")}>elegir contacto</button>,
}));

const openAndPick = () => {
  fireEvent.click(screen.getByRole("button", { name: /Registrar venta/ }));
  fireEvent.click(screen.getByText("elegir contacto"));
  fireEvent.change(screen.getByLabelText("Servicio", { selector: "#sale-service" }), { target: { value: "s1" } });
};

describe("CrmVentas", () => {
  beforeEach(() => {
    create.mockClear();
    update.mockClear();
    margins = [];
    sales = [
      sale("v1", { contact_name: "Beto", service_name: "Ebook", amount: 25, currency: "BOB" }),
      sale("v2", { contact_name: "Caro", service_name: "Web", amount: 100, currency: "USD" }),
    ];
  });

  it("muestra totales e historial en una sola pantalla y los filtros afectan a los dos", () => {
    render(<CrmVentas />);
    expect(screen.getByText("Historial")).toBeInTheDocument();
    expect(screen.getByText("Total BOB · todo el historial")).toBeInTheDocument();
    expect(screen.getByText("Total USD · todo el historial")).toBeInTheDocument();
    expect(screen.queryByText("Recordatorios de cobro")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Cliente"), { target: { value: "beto" } });
    expect(screen.queryByText("Total USD · todo el historial")).not.toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: "Caro" })).not.toBeInTheDocument();
  });

  it("muestra cuánto queda de cada venta y lo deja ajustar desde la tabla", () => {
    margins = [{ sale_id: "v2", margin_type: "pct", margin: 90, note: "Stripe" }];
    render(<CrmVentas />);
    expect(screen.getByRole("columnheader", { name: "Te queda" })).toBeInTheDocument();
    // Sin ajustar cuenta al 100 %; la ajustada muestra lo que queda
    expect(screen.getByRole("button", { name: /Bs25\.00\s*100 %/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /\$90\.00\s*90 %/ }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("Te queda")).toHaveValue("90");
  });

  it("registra la primera venta con el precio base y deja el recordatorio del próximo cobro", async () => {
    render(<CrmVentas />);
    openAndPick();
    fireEvent.click(screen.getByRole("button", { name: /Guardar venta/ }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0][0]).toEqual({
      contact_id: "c1", contact_name: "Ana", service_id: "s1", service_name: "Marketing",
      amount: 1000, currency: "USD", type: "initial", notes: "[Pago Inicial]",
      next_renewal_date: nextMonth, next_renewal_amount: 500, next_renewal_currency: "BOB",
    });
  });

  it("en un pago posterior propone el monto y la moneda recurrentes", async () => {
    sales = [sale("v0", { contact_id: "c1", contact_name: "Ana", service_id: "s1", service_name: "Marketing", amount: 1000, currency: "USD" })];
    render(<CrmVentas />);
    openAndPick();
    fireEvent.click(screen.getByRole("button", { name: /Guardar venta/ }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0][0]).toMatchObject({ amount: 500, currency: "BOB", type: "recurring", notes: "[Pago recurrente]" });
  });

  const subscription = (id: string, created: number, next: string | null) => sale(id, {
    created_at: new Date(Date.now() - created * 86_400_000).toISOString(), contact_id: "c1", contact_name: "Ana",
    service_id: "s1", service_name: "Marketing", amount: 1000, currency: "USD",
    next_renewal_date: next, next_renewal_amount: 300, next_renewal_currency: "BOB",
  });

  it("muestra el recordatorio vencido y se puede eliminar", async () => {
    sales = [subscription("vieja", 40, daysFromNow(-10)), subscription("nueva", 5, daysFromNow(-2))];
    render(<CrmVentas />);
    expect(screen.getByText("Recordatorios de cobro")).toBeInTheDocument();
    expect(screen.getByText("Vencido hace 2 días")).toBeInTheDocument();
    expect(screen.queryByText("Vencido hace 10 días")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Eliminar recordatorio de Ana" }));
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(update.mock.calls[0][0]).toMatchObject({ id: "nueva", next_renewal_date: null });
  });

  it("al eliminarlo no reaparece el de un pago anterior, y los lejanos no se muestran", () => {
    sales = [subscription("vieja", 40, daysFromNow(-10)), subscription("nueva", 5, null)];
    const { unmount } = render(<CrmVentas />);
    expect(screen.queryByText("Recordatorios de cobro")).not.toBeInTheDocument();
    unmount();
    sales = [subscription("lejana", 1, daysFromNow(20))];
    render(<CrmVentas />);
    expect(screen.queryByText("Recordatorios de cobro")).not.toBeInTheDocument();
  });

  it("«Registrar pago» abre el formulario con lo pactado con ese cliente", async () => {
    sales = [subscription("nueva", 30, daysFromNow(3))];
    render(<CrmVentas />);
    fireEvent.click(screen.getByRole("button", { name: "Registrar pago" }));
    fireEvent.click(screen.getByRole("button", { name: /Guardar venta/ }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0][0]).toMatchObject({
      contact_id: "c1", service_id: "s1", amount: 300, currency: "BOB", type: "recurring",
      next_renewal_date: nextMonth, next_renewal_amount: 300, next_renewal_currency: "BOB",
    });
  });
});
