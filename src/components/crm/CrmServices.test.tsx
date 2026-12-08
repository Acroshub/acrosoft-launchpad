import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import CrmServices from "./CrmServices";

const create = vi.fn().mockResolvedValue({ id: "s1" });
let services: unknown[] = [];

vi.mock("@/hooks/useCrmData", () => ({
  useServices: () => ({ data: services, isLoading: false }),
  useCreateService: () => ({ mutateAsync: create }),
  useUpdateService: () => ({ mutateAsync: vi.fn() }),
  useDeleteService: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

const options = () => screen.getAllByRole("option").map((o) => (o as HTMLOptionElement).value);

describe("CrmServices", () => {
  beforeEach(() => { create.mockClear(); sessionStorage.clear(); services = []; });

  it("el asistente tiene 3 pasos, solo exige el nombre y solo ofrece USD y BOB", async () => {
    render(<CrmServices />);
    fireEvent.click(screen.getByRole("button", { name: /Nuevo servicio/ }));
    expect(screen.getByText("Información — Paso 1 de 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Continuar/ })).toBeDisabled();
    expect(screen.queryByText(/Imagen del servicio/)).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/Diseño Web/), { target: { value: " Poda " } });
    fireEvent.click(screen.getByRole("button", { name: /Continuar/ }));
    expect(options()).toEqual(["USD", "BOB"]);
    expect(screen.queryByText(/Descuento/)).not.toBeInTheDocument();
    expect(screen.queryByText(/otra moneda/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Continuar/ }));
    fireEvent.click(screen.getByRole("button", { name: "Crear servicio" }));

    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0][0]).toEqual({
      name: "Poda", description: null, price: 0, currency: "USD",
      is_recurring: false, recurring_price: null, recurring_currency: null, recurring_interval: null, active: true,
    });
  });

  it("al editar no aparecen FAQs, métodos de pago ni la opción SaaS", () => {
    services = [{ id: "s1", name: "Marketing", description: null, price: 1000, currency: "USD", is_recurring: true,
      recurring_price: 500, recurring_currency: "BOB", recurring_interval: "mensual", active: true }];
    render(<CrmServices />);
    expect(screen.getByText("+Bs500.00 / Mensual")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Marketing"));
    for (const tab of screen.getAllByRole("button", { name: /^Precios/ })) fireEvent.click(tab);
    expect(screen.getAllByText("Cobro recurrente").length).toBeGreaterThan(0);
    expect(screen.queryByText(/FAQs|Métodos de pago|Servicio SaaS|Descuento/)).not.toBeInTheDocument();
  });
});
