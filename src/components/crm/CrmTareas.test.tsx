import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import CrmTareas from "./CrmTareas";

let boards: any[] = [];
let tasks: any[] = [];
const createBoard = vi.fn(async (b: any) => ({ id: "nuevo", ...b }));
const createTask = vi.fn(async (t: any) => t);

vi.mock("@/hooks/useCrmData", () => ({
  useTaskBoards: () => ({ data: boards, isLoading: false }),
  useCreateTaskBoard: () => ({ mutateAsync: createBoard }),
  useUpdateTaskBoard: () => ({ mutateAsync: vi.fn() }),
  useDeleteTaskBoard: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useTasks: () => ({ data: tasks }),
  useCreateTask: () => ({ mutateAsync: createTask, isPending: false }),
  useUpdateTask: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteTask: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useContacts: () => ({ data: [] }),
  useBatchUpdateTaskStage: () => ({ mutateAsync: vi.fn() }),
  useMoveTasks: () => vi.fn(async () => {}),
  usePushReminders: () => ({ data: [] }),
  useCreatePushReminder: () => ({ mutateAsync: vi.fn() }),
  useDeletePushReminder: () => ({ mutateAsync: vi.fn() }),
}));

const board = { id: "b1", name: "Equipo", columns: ["Por hacer", "En progreso", "Completado"] };
const task = (over: object = {}) => ({
  id: "t1", board_id: "b1", title: "Llamar a Pedro", description: null, priority: "high",
  stage: "Por hacer", position: 0, contact_id: null, created_at: "2026-12-09T00:00:00Z", ...over,
});

beforeEach(() => {
  boards = []; tasks = [];
  createBoard.mockClear(); createTask.mockClear();
});

describe("CrmTareas", () => {
  it("sin tableros ofrece crear el primero, con las tres columnas de siempre", async () => {
    render(<CrmTareas />);
    expect(screen.getByText("Sin tableros")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Crear primer tablero/ }));
    fireEvent.change(await screen.findByPlaceholderText("Ej: Tareas del equipo"), { target: { value: "Pendientes" } });
    fireEvent.click(screen.getByRole("button", { name: /Crear tablero/ }));
    await waitFor(() => expect(createBoard).toHaveBeenCalledWith({ name: "Pendientes", columns: ["Por hacer", "En progreso", "Completado"] }));
  });

  it("muestra las tarjetas en su columna y permite crear una", async () => {
    boards = [board]; tasks = [task()];
    render(<CrmTareas />);
    expect(screen.getAllByText("Llamar a Pedro").length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("button", { name: /Añadir tarea/ })[0]);
    fireEvent.change(screen.getAllByPlaceholderText("Título *")[0], { target: { value: "Enviar propuesta" } });
    fireEvent.click(screen.getAllByRole("button", { name: /Guardar/ })[0]);
    await waitFor(() => expect(createTask).toHaveBeenCalled());
    expect(createTask.mock.calls[0][0]).toMatchObject({ board_id: "b1", title: "Enviar propuesta", stage: "Por hacer" });
  });
});
