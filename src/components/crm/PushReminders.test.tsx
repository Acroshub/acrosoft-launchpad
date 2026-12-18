import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import PushReminders from "./PushReminders";

let reminders: any[] = [];
const create = vi.fn(async (_r: any) => {});
const remove = vi.fn(async (_r: any) => {});
const update = vi.fn(async (_r: any) => {});
const toastError = vi.fn();

vi.mock("sonner", () => ({ toast: { error: (m: string) => toastError(m), success: vi.fn() } }));
vi.mock("@/hooks/useCrmData", () => ({
  usePushReminders: () => ({ data: reminders }),
  useCreatePushReminder: () => ({ mutateAsync: create }),
  useDeletePushReminder: () => ({ mutateAsync: remove }),
  useUpdatePushReminder: () => ({ mutateAsync: update }),
}));

const base = { user_id: "u", contact_id: "c1", task_id: null, created_at: "2026-12-09T00:00:00Z", sent_at: null, error: null };

beforeEach(() => {
  reminders = [];
  create.mockClear(); remove.mockClear(); update.mockClear(); toastError.mockClear();
});

describe("PushReminders", () => {
  it("muestra los pendientes y el historial de su contacto, y no los de otro", () => {
    reminders = [
      { ...base, id: "1", title: "t", message: "Llamar mañana", remind_at: "2099-01-01T15:00:00Z", status: "pending" },
      { ...base, id: "2", title: "t", message: "Ya enviado", remind_at: "2026-12-01T15:00:00Z", status: "sent" },
      { ...base, id: "3", title: "t", message: "Sin dispositivos", remind_at: "2026-12-02T15:00:00Z", status: "failed", error: "No hay ningún dispositivo" },
      { ...base, id: "4", contact_id: "otro", title: "t", message: "De otro contacto", remind_at: "2099-01-01T15:00:00Z", status: "pending" },
    ];
    render(<PushReminders contactId="c1" label="Ana" />);
    expect(screen.getByText("Llamar mañana")).toBeInTheDocument();
    expect(screen.getByText("Ya enviado")).toBeInTheDocument();
    expect(screen.getByText("No hay ningún dispositivo")).toBeInTheDocument();
    expect(screen.queryByText("De otro contacto")).not.toBeInTheDocument();
  });

  it("programa un recordatorio con el título del contacto, el mensaje y la hora elegida", async () => {
    render(<PushReminders contactId="c1" label="Ana Pérez" />);
    fireEvent.click(screen.getByRole("button", { name: /Añadir recordatorio/ }));
    fireEvent.change(screen.getByPlaceholderText(/¿Qué te recordamos/), { target: { value: "  Enviar propuesta " } });
    fireEvent.click(screen.getByRole("button", { name: "Programar" }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    const sent = create.mock.calls[0][0];
    expect(sent).toMatchObject({ contact_id: "c1", task_id: null, title: "🔔 Ana Pérez", message: "Enviar propuesta" });
    expect(new Date(sent.remind_at).getTime()).toBeGreaterThan(Date.now());
  });

  it("de una tarea cuelga de la tarea, no de un contacto", async () => {
    render(<PushReminders bare taskId="t9" label="Llamar a Pedro" />);
    fireEvent.click(screen.getByRole("button", { name: /Añadir recordatorio/ }));
    fireEvent.click(screen.getByRole("button", { name: "Programar" }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0][0]).toMatchObject({ task_id: "t9", contact_id: null, title: "🔔 Llamar a Pedro" });
  });

  it("no deja programar una hora que ya pasó", () => {
    render(<PushReminders contactId="c1" label="Ana" />);
    fireEvent.click(screen.getByRole("button", { name: /Añadir recordatorio/ }));
    fireEvent.change(screen.getByDisplayValue(/\d{4}-\d{2}-\d{2}T/), { target: { value: "2020-01-01T10:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Programar" }));
    expect(create).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledWith("La hora ya pasó: elige una futura");
  });

  it("elimina un recordatorio pendiente", () => {
    reminders = [{ ...base, id: "1", title: "t", message: "x", remind_at: "2099-01-01T15:00:00Z", status: "pending" }];
    render(<PushReminders contactId="c1" label="Ana" />);
    fireEvent.click(screen.getByRole("button", { name: "Eliminar recordatorio" }));
    expect(remove).toHaveBeenCalledWith({ id: "1" });
  });

  it("edita el texto y la hora de un recordatorio pendiente", async () => {
    reminders = [{ ...base, id: "1", title: "t", message: "Llamar", remind_at: "2099-01-01T15:00:00Z", status: "pending" }];
    render(<PushReminders contactId="c1" label="Ana" />);
    fireEvent.click(screen.getByRole("button", { name: "Editar recordatorio" }));
    fireEvent.change(screen.getByDisplayValue("Llamar"), { target: { value: "Llamar y enviar propuesta" } });
    fireEvent.change(screen.getByLabelText("Fecha y hora"), { target: { value: "2099-02-03T10:30" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(update).toHaveBeenCalled());
    const sent = update.mock.calls[0][0];
    expect(sent).toMatchObject({ id: "1", message: "Llamar y enviar propuesta", timezone: null });
    expect(sent.remind_at).toBe(new Date(2099, 1, 3, 10, 30).toISOString());
    expect(create).not.toHaveBeenCalled();
  });

  it("uno ya enviado también se edita y vuelve a programarse", async () => {
    reminders = [{ ...base, id: "2", title: "t", message: "Ya enviado", remind_at: "2026-12-01T15:00:00Z", status: "sent" }];
    render(<PushReminders contactId="c1" label="Ana" />);
    fireEvent.click(screen.getByRole("button", { name: "Editar y volver a programar" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(new Date(update.mock.calls[0][0].remind_at).getTime()).toBeGreaterThan(Date.now());
  });

  it("con la zona del contacto, la hora escrita es la de él", async () => {
    render(<PushReminders contactId="c1" label="Ana" contactTimezone="Pacific/Kiritimati" />);
    fireEvent.click(screen.getByRole("button", { name: /Añadir recordatorio/ }));
    fireEvent.click(screen.getByRole("radio", { name: /Su hora/ }));
    fireEvent.change(screen.getByLabelText("Fecha y hora"), { target: { value: "2099-01-01T09:00" } });
    expect(screen.getByText(/Tu hora:/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Programar" }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    // Kiritimati va 14 h adelantada respecto a UTC
    expect(create.mock.calls[0][0]).toMatchObject({ remind_at: "2098-12-31T19:00:00.000Z", timezone: "Pacific/Kiritimati" });
  });

  it("sin zona del contacto no ofrece elegir zona", () => {
    render(<PushReminders contactId="c1" label="Ana" />);
    fireEvent.click(screen.getByRole("button", { name: /Añadir recordatorio/ }));
    expect(screen.queryByRole("radio", { name: /Su hora/ })).not.toBeInTheDocument();
  });

  it("muestra en la hora del contacto los que se programaron así", () => {
    reminders = [{ ...base, id: "1", title: "t", message: "x", remind_at: "2098-12-31T19:00:00Z", status: "pending", timezone: "Pacific/Kiritimati" }];
    render(<PushReminders contactId="c1" label="Ana" contactTimezone="Pacific/Kiritimati" />);
    expect(screen.getByText(/su hora/)).toBeInTheDocument();
  });
});
