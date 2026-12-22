import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SaasAccessPanel from "./SaasAccessPanel";

const state = vi.hoisted(() => ({ access: null as Record<string, unknown> | null, activate: vi.fn(), setPaused: vi.fn(), saveNotes: vi.fn() }));

vi.mock("@/hooks/useCrmData", () => ({
  useSaasAccess: () => ({ data: state.access, isLoading: false, isError: false }),
  useActivateSaasClient: () => ({ mutateAsync: state.activate, isPending: false }),
  useSetSaasPaused: () => ({ mutateAsync: state.setPaused, isPending: false }),
  useUpdateSaasNotes: () => ({ mutateAsync: state.saveNotes, isPending: false }),
}));

const PACIFIC = { timezone: "America/Los_Angeles", reason: "Estado: California", unsure: false };

const renderPanel = (props: Partial<Parameters<typeof SaasAccessPanel>[0]> = {}) =>
  render(
    <SaasAccessPanel
      contactId="c1" contactName="Ramírez Tree Service" contactEmail={null} contactPhone="+1 713 555 0101"
      hasAccount={false} hasOnboardingSchedule timezoneGuess={PACIFIC} isSuperAdmin
      {...props}
    />,
  );

const open = () => fireEvent.click(screen.getByRole("button", { name: "Habilitar SaaS" }));
const confirm = () => screen.getByRole("button", { name: "Habilitar acceso" });

describe("Ficha del contacto — Habilitar SaaS", () => {
  beforeEach(() => {
    state.access = null;
    state.setPaused.mockReset().mockResolvedValue(undefined);
    state.saveNotes.mockReset().mockResolvedValue(undefined);
    state.activate.mockReset().mockResolvedValue({ success: true, is_new_user: true, phone_login_ready: true });
  });
  afterEach(cleanup);

  it("con solo teléfono habilita por número, sin invitación", async () => {
    renderPanel();
    open();
    expect(screen.getByRole("radio", { name: "Solo con su número" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Invitación por email" })).toBeDisabled();
    fireEvent.click(confirm());
    await waitFor(() => expect(state.activate).toHaveBeenCalledWith(
      expect.objectContaining({ contact_id: "c1", login_method: "phone", calendar: { timezone: "America/Los_Angeles" } }),
    ));
  });

  it("propone la zona de su ubicación y dice de dónde salió", () => {
    renderPanel();
    open();
    expect(screen.getByLabelText("Zona horaria del calendario")).toHaveValue("America/Los_Angeles");
    expect(screen.getByText("Según su onboarding (Estado: California).")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Zona horaria del calendario"), { target: { value: "America/Chicago" } });
    expect(screen.getByText(/Cambiada a mano/)).toBeInTheDocument();
  });

  it("sin ubicación no deja habilitar hasta elegir la zona (o quitar el calendario)", () => {
    renderPanel({ timezoneGuess: null });
    open();
    expect(screen.getByLabelText("Zona horaria del calendario")).toHaveValue("");
    expect(confirm()).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Crear su calendario de reservas" }));
    expect(confirm()).toBeEnabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Crear su calendario de reservas" }));
    fireEvent.change(screen.getByLabelText("Zona horaria del calendario"), { target: { value: "America/New_York" } });
    expect(confirm()).toBeEnabled();
  });

  it("el calendario usa la zona horaria elegida y se puede desmarcar", async () => {
    renderPanel();
    open();
    fireEvent.change(screen.getByLabelText("Zona horaria del calendario"), { target: { value: "America/Chicago" } });
    fireEvent.click(confirm());
    await waitFor(() => expect(state.activate).toHaveBeenLastCalledWith(
      expect.objectContaining({ calendar: { timezone: "America/Chicago" } }),
    ));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    open();
    fireEvent.click(screen.getByRole("checkbox", { name: "Crear su calendario de reservas" }));
    expect(screen.queryByLabelText("Zona horaria del calendario")).toBeNull();
    fireEvent.click(confirm());
    await waitFor(() => expect(state.activate).toHaveBeenCalledTimes(2));
    expect(state.activate.mock.calls[1][0]).not.toHaveProperty("calendar");
  });

  it("con invitación por email también crea el calendario", async () => {
    renderPanel({ contactEmail: "dueno@ramirez.com" });
    open();
    fireEvent.click(confirm());
    await waitFor(() => expect(state.activate).toHaveBeenCalledWith(
      expect.objectContaining({ login_method: "email", calendar: { timezone: "America/Los_Angeles" } }),
    ));
  });

  it("dice de dónde sale el horario", () => {
    renderPanel();
    open();
    expect(screen.getByText("Horario: el que puso en «Onboarding Acros».")).toBeInTheDocument();
    cleanup();
    renderPanel({ hasOnboardingSchedule: false });
    open();
    expect(screen.getByText(/No encontré su horario/)).toBeInTheDocument();
  });

  it("con email y teléfono propone el email y permite elegir el número", async () => {
    renderPanel({ contactEmail: "dueno@ramirez.com" });
    open();
    expect(screen.getByRole("radio", { name: "Invitación por email" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Solo con su número" }));
    fireEvent.click(confirm());
    await waitFor(() => expect(state.activate).toHaveBeenCalledWith(expect.objectContaining({ login_method: "phone" })));
  });

  it("sin email ni teléfono válido no deja confirmar", () => {
    renderPanel({ contactPhone: "PE.890226963914597" });
    open();
    expect(confirm()).toBeDisabled();
  });

  it("si la cuenta ya existe solo activa el acceso, sin elegir método", async () => {
    renderPanel({ hasAccount: true });
    open();
    expect(screen.queryByRole("radio")).toBeNull();
    fireEvent.click(confirm());
    await waitFor(() => expect(state.activate).toHaveBeenCalled());
    expect(state.activate.mock.calls[0][0]).not.toHaveProperty("login_method");
    expect(state.activate.mock.calls[0][0]).not.toHaveProperty("calendar");
  });

  it("con acceso activo muestra la tarjeta y no el botón de habilitar", () => {
    state.access = { status: "active", starts_at: "2026-11-23", expires_at: null };
    renderPanel();
    expect(screen.queryByRole("button", { name: "Habilitar SaaS" })).toBeNull();
    expect(screen.getByRole("button", { name: "Pausar acceso" })).toBeInTheDocument();
  });

  it("no aparece para quien no es superadmin", () => {
    const { container } = renderPanel({ isSuperAdmin: false });
    expect(container).toBeEmptyDOMElement();
  });

  it("al habilitar no pide fechas (el tiempo de servicio se define aparte)", async () => {
    renderPanel();
    open();
    expect(screen.queryByText(/Fecha de inicio/i)).toBeNull();
    expect(screen.queryByText(/Vencimiento/i)).toBeNull();
    expect(document.querySelector("input[type='date']")).toBeNull();
    fireEvent.click(confirm());
    await waitFor(() => expect(state.activate).toHaveBeenCalled());
    const sent = state.activate.mock.calls[0][0];
    expect(sent).not.toHaveProperty("starts_at");
    expect(sent).not.toHaveProperty("expires_at");
  });

  it("al habilitar no se elige ningún plan", () => {
    renderPanel();
    open();
    expect(screen.queryByText("Plan")).toBeNull();
  });

  it("pausar y reactivar son la única forma de cambiar el estado", async () => {
    state.access = { status: "active" };
    renderPanel({ hasAccount: true });
    fireEvent.click(screen.getByRole("button", { name: "Pausar acceso" }));
    await waitFor(() => expect(state.setPaused).toHaveBeenCalledWith({ contact_id: "c1", paused: true }));
    cleanup();
    state.access = { status: "suspended" };
    renderPanel({ hasAccount: true });
    expect(screen.getByText("Pausado")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reactivar acceso" }));
    await waitFor(() => expect(state.setPaused).toHaveBeenLastCalledWith({ contact_id: "c1", paused: false }));
  });

  it("editar las notas de una cuenta pausada no la reactiva", async () => {
    state.access = { status: "suspended", notes: null };
    renderPanel({ hasAccount: true });
    fireEvent.click(screen.getByRole("button", { name: "Notas" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Vuelve en marzo" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(state.saveNotes).toHaveBeenCalledWith({ contact_id: "c1", notes: "Vuelve en marzo" }));
    expect(state.activate).not.toHaveBeenCalled();
    expect(state.setPaused).not.toHaveBeenCalled();
  });

  it("la tarjeta del acceso ya no muestra fechas", () => {
    state.access = { status: "active", starts_at: "2026-11-23", expires_at: null };
    renderPanel();
    expect(screen.queryByText(/Desde/)).toBeNull();
    expect(screen.queryByText(/Sin vencimiento/)).toBeNull();
  });
});
