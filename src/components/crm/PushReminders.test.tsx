import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import PushReminders from "./PushReminders";

let reminders: any[] = [];
const create = vi.fn(async (_r: any) => {});
const remove = vi.fn(async (_r: any) => {});
const toastError = vi.fn();

vi.mock("sonner", () => ({ toast: { error: (m: string) => toastError(m), success: vi.fn() } }));
vi.mock("@/hooks/useCrmData", () => ({
  usePushReminders: () => ({ data: reminders }),
  useCreatePushReminder: () => ({ mutateAsync: create }),
  useDeletePushReminder: () => ({ mutateAsync: remove }),
}));

const base = { user_id: "u", contact_id: "c1", task_id: null, created_at: "2026-12-09T00:00:00Z", sent_at: null, error: null };

beforeEach(() => {
  reminders = [];
  create.mockClear(); remove.mockClear(); toastError.mockClear();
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
});
