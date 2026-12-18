import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ContactServiceTime from "./ContactServiceTime";
import { addMonthsIso, todayIso } from "@/lib/serviceTime";

const state = vi.hoisted(() => ({ access: null as Record<string, unknown> | null, save: vi.fn() }));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/hooks/useCrmData", () => ({
  useSaasAccess: () => ({ data: state.access }),
  useUpdateServiceTime: () => ({ mutateAsync: state.save, isPending: false }),
}));

const today = todayIso();
const shift = (days: number) => { const d = new Date(`${today}T00:00:00`); d.setDate(d.getDate() + days); return todayIso(d); };
const renderRow = (canEdit = true) => render(<ContactServiceTime contactId="c1" contactName="Geo Tree" canEdit={canEdit} />);

beforeEach(() => { state.access = { status: "active", starts_at: "2026-11-23", expires_at: null }; state.save.mockReset().mockResolvedValue(undefined); });
afterEach(cleanup);

describe("ContactServiceTime (tiempo de servicio en la ficha)", () => {
  it("no aparece si el contacto no tiene SaaS, o si está suspendido", () => {
    state.access = null;
    expect(renderRow().container.textContent).toBe("");
    cleanup();
    state.access = { status: "suspended", service_starts_at: shift(-5), service_ends_at: shift(20) };
    expect(renderRow().container.textContent).toBe("");
  });

  it("sin fechas ofrece definirlas, y el acceso SaaS (starts_at) no cuenta como inicio del servicio", () => {
    renderRow();
    expect(screen.getByRole("button", { name: /Tiempo de servicio/ })).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("con fechas muestra cuánto queda y la barra", () => {
    state.access = { status: "active", service_starts_at: shift(-30), service_ends_at: shift(30) };
    renderRow();
    expect(screen.getByText("Quedan 30 días")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("50");
  });

  it("un atajo de meses calcula la fecha final y se guarda en las columnas del servicio", async () => {
    renderRow();
    fireEvent.click(screen.getByRole("button", { name: /Tiempo de servicio/ }));
    fireEvent.change(screen.getByLabelText("Inició el"), { target: { value: "2026-12-15" } });
    fireEvent.click(screen.getByRole("radio", { name: "3 meses" }));
    expect(screen.getByLabelText("Termina el")).toHaveValue("2027-03-15");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(state.save).toHaveBeenCalledWith({ contact_id: "c1", service_starts_at: "2026-12-15", service_ends_at: "2027-03-15" }));
  });

  it("al mover el inicio, la fecha final se mueve con él si eran meses exactos", () => {
    state.access = { status: "active", service_starts_at: "2026-12-15", service_ends_at: addMonthsIso("2026-12-15", 3) };
    renderRow();
    fireEvent.click(screen.getByRole("button", { name: "Editar tiempo de servicio" }));
    expect(screen.getByRole("radio", { name: "3 meses" })).toHaveAttribute("aria-checked", "true");
    fireEvent.change(screen.getByLabelText("Inició el"), { target: { value: "2027-01-10" } });
    expect(screen.getByLabelText("Termina el")).toHaveValue("2027-04-10");
  });

  it("no deja guardar sin inicio ni con el fin antes del inicio", () => {
    renderRow();
    fireEvent.click(screen.getByRole("button", { name: /Tiempo de servicio/ }));
    fireEvent.change(screen.getByLabelText("Inició el"), { target: { value: "" } });
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Inició el"), { target: { value: "2026-12-15" } });
    fireEvent.change(screen.getByLabelText("Termina el"), { target: { value: "2026-12-01" } });
    expect(screen.getByText(/no puede ser antes del inicio/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
  });

  it("«Quitar» pide un segundo toque y borra las dos fechas", async () => {
    state.access = { status: "active", service_starts_at: shift(-10), service_ends_at: shift(20) };
    renderRow();
    fireEvent.click(screen.getByRole("button", { name: "Editar tiempo de servicio" }));
    fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
    expect(state.save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Toca otra vez/ }));
    await waitFor(() => expect(state.save).toHaveBeenCalledWith({ contact_id: "c1", service_starts_at: null, service_ends_at: null }));
  });

  it("sin permiso de editar se ve pero no se puede cambiar", () => {
    state.access = { status: "active", service_starts_at: shift(-10), service_ends_at: shift(20) };
    renderRow(false);
    expect(screen.getByText("Quedan 20 días")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Editar tiempo de servicio" })).toBeNull();
  });
});
