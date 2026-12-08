import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import CrmVentas from "./CrmVentas";

// jsdom no trae ResizeObserver y la gráfica lo necesita.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const create = vi.fn().mockResolvedValue({});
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
  useUpdateSale: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteSale: () => ({ mutateAsync: vi.fn(), isPending: false }),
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
    expect(screen.queryByText(/Renovaci|Vence/)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Cliente"), { target: { value: "beto" } });
    expect(screen.queryByText("Total USD · todo el historial")).not.toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: "Caro" })).not.toBeInTheDocument();
  });

  it("registra la primera venta con el precio base y sin datos de renovación", async () => {
    render(<CrmVentas />);
    openAndPick();
    fireEvent.click(screen.getByRole("button", { name: /Guardar venta/ }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0][0]).toEqual({
      contact_id: "c1", contact_name: "Ana", service_id: "s1", service_name: "Marketing",
      amount: 1000, currency: "USD", type: "initial", notes: "[Pago Inicial]",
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
});
