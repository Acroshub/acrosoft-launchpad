import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import PendingRemindersCard from "./PendingRemindersCard";

let reminders: any[] = [];
let reminderTasks: any[] = [];
const boards = [
  { id: "b1", name: "Ventas", columns: ["Por hacer", "En progreso", "Completado"], user_id: "u", created_at: "" },
  { id: "b2", name: "Personal", columns: ["Hoy", "Luego"], user_id: "u", created_at: "" },
];
const tasksByBoard: Record<string, any[]> = {
  b1: [
    { id: "t1", board_id: "b1", title: "Llamar a Pedro", stage: "Por hacer", position: 20, priority: "high", contact_id: "c1", description: null },
    { id: "t2", board_id: "b1", title: "Enviar cotización", stage: "Por hacer", position: 10, priority: null, contact_id: null, description: null },
    { id: "t3", board_id: "b1", title: "Ya cerrada", stage: "Completado", position: 10, priority: null, contact_id: null, description: null },
  ],
  b2: [{ id: "t4", board_id: "b2", title: "Pagar luz", stage: "Hoy", position: 10, priority: null, contact_id: null, description: null }],
};

vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: reminderTasks }) }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/hooks/useCrmData", () => ({
  useTaskBoards: () => ({ data: boards }),
  useTasks: (id: string | null) => ({ data: id ? tasksByBoard[id] : [] }),
  useContacts: () => ({ data: [{ id: "c1", name: "Pedro Gómez" }, { id: "c2", name: "Ana Ruiz" }] }),
  usePushReminders: () => ({ data: reminders }),
}));

const base = { user_id: "u", created_at: "", sent_at: null, error: null, task_id: null, contact_id: null };

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  reminders = [];
  reminderTasks = [];
});

describe("PendingRemindersCard", () => {
  it("muestra las tareas de la primera columna del primer tablero, en su orden", () => {
    render(<PendingRemindersCard onOpenTasks={vi.fn()} onOpenContact={vi.fn()} />);
    const titles = screen.getAllByText(/Llamar a Pedro|Enviar cotización/).map((n) => n.textContent);
    expect(titles).toEqual(["Enviar cotización", "Llamar a Pedro"]);
    expect(screen.getByText("Pedro Gómez")).toBeInTheDocument();
    expect(screen.queryByText("Ya cerrada")).not.toBeInTheDocument();
  });

  it("usa el tablero y la columna guardados", () => {
    localStorage.setItem("crm_home_pending", JSON.stringify({ boardId: "b1", column: "Completado" }));
    render(<PendingRemindersCard onOpenTasks={vi.fn()} onOpenContact={vi.fn()} />);
    expect(screen.getByText("Ya cerrada")).toBeInTheDocument();
    expect(screen.queryByText("Llamar a Pedro")).not.toBeInTheDocument();
  });

  it("si la columna guardada ya no existe, vuelve a la primera", () => {
    localStorage.setItem("crm_home_pending", JSON.stringify({ boardId: "b2", column: "Borrada" }));
    render(<PendingRemindersCard onOpenTasks={vi.fn()} onOpenContact={vi.fn()} />);
    expect(screen.getByText("Pagar luz")).toBeInTheDocument();
  });

  it("lista solo los recordatorios por enviar, con su contacto o tarea, y abre el origen", () => {
    reminders = [
      { ...base, id: "r1", contact_id: "c2", title: "🔔 Ana Ruiz", message: "Confirmar visita", remind_at: "2099-01-02T15:00:00Z", status: "pending" },
      { ...base, id: "r2", task_id: "t4", title: "🔔 Pagar luz", message: "", remind_at: "2099-01-01T15:00:00Z", status: "pending" },
      { ...base, id: "r3", contact_id: "c1", title: "🔔 Pedro", message: "Ya salió", remind_at: "2026-12-01T15:00:00Z", status: "sent" },
    ];
    reminderTasks = [{ id: "t4", title: "Pagar luz", board_id: "b2", stage: "Hoy" }];
    const onOpenTasks = vi.fn();
    const onOpenContact = vi.fn();
    render(<PendingRemindersCard onOpenTasks={onOpenTasks} onOpenContact={onOpenContact} />);

    expect(screen.getByText("Confirmar visita")).toBeInTheDocument();
    expect(screen.queryByText("Ya salió")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Confirmar visita"));
    expect(onOpenContact).toHaveBeenCalledWith("c2");

    fireEvent.click(screen.getByText("Pagar luz"));
    expect(onOpenTasks).toHaveBeenCalled();
    expect(sessionStorage.getItem("crm_open_task_board")).toBe("b2");
  });
});
