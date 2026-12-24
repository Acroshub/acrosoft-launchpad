import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import CrmExpandlogy from "./CrmExpandlogy";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

let entries: any[] = [];
let sheets: any[] = [];
let config: any;
const sheet = (p = {}) => ({ id: "s1", created_at: "2026-03-01T00:00:00Z", name: "Marzo", hidden_at: null, ...p });
const rates = [{ year: 2026, normal_rate: 20, overtime_rate: 30 }];
const m = {
  saveEntry: vi.fn(async (_: any) => {}), removeEntry: vi.fn(async (_: any) => {}), saveSheet: vi.fn(async (_: any) => {}), removeSheet: vi.fn(async (_: any) => {}),
  saveRates: vi.fn(async (_: any) => {}), saveConfig: vi.fn(async (_: any) => {}),
};
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/hooks/useWorkLog", () => ({
  useWorkSheets: () => ({ data: sheets }),
  useWorkEntries: () => ({ data: entries }),
  useWorkRates: () => ({ data: rates }),
  useWorkStatementConfig: () => ({ data: config }),
  useWorkLogMutations: () => Object.fromEntries(Object.entries(m).map(([k, fn]) => [k, { mutateAsync: fn, isPending: false }])),
}));

const entry = (p = {}) => ({
  id: "e1", created_at: "2026-03-02T00:00:00Z", work_date: "2026-03-01", job: "Ciclos Todoist", description: "Descripción en Slack",
  kind: "normal", minutes: 90, amount: null, sheet_id: "s1", ...p,
});
beforeEach(() => { entries = []; sheets = [sheet()]; config = { public_token: null, public_sheet_id: "s1", payment_url: null }; Object.values(m).forEach((f) => f.mockClear()); });

describe("CrmExpandlogy", () => {
  it("el trabajo nuevo trae los valores por defecto y guarda horas + minutos", async () => {
    render(<CrmExpandlogy />);
    fireEvent.click(screen.getByText("Agregar"));
    fireEvent.change(screen.getByLabelText("Fecha"), { target: { value: "2026-05-04" } });
    fireEvent.change(screen.getByLabelText("Horas"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Minutos"), { target: { value: "30" } });
    expect(screen.getByText("$50.00")).toBeTruthy();
    fireEvent.click(screen.getByText("Guardar"));
    await waitFor(() => expect(m.saveEntry).toHaveBeenCalledWith(expect.objectContaining({
      work_date: "2026-05-04", job: "Ciclos Todoist", description: "Descripción en Slack", kind: "normal", minutes: 150, amount: null, sheet_id: "s1",
    })));
  });

  it("por proyecto pide el monto y no las horas", async () => {
    render(<CrmExpandlogy />);
    fireEvent.click(screen.getByText("Agregar"));
    fireEvent.click(screen.getByRole("radio", { name: "Por proyecto" }));
    expect(screen.queryByLabelText("Horas")).toBeNull();
    fireEvent.change(screen.getByLabelText("Monto ($)"), { target: { value: "300" } });
    fireEvent.click(screen.getByText("Guardar"));
    await waitFor(() => expect(m.saveEntry).toHaveBeenCalledWith(expect.objectContaining({ kind: "project", minutes: null, amount: 300 })));
  });

  it("cada tabla muestra solo sus trabajos", () => {
    sheets = [sheet(), sheet({ id: "s2", name: "Abril" })];
    entries = [entry(), entry({ id: "e2", sheet_id: "s2", kind: "project", minutes: null, amount: 500 })];
    render(<CrmExpandlogy />);
    expect(screen.getByTestId("work-total").textContent).toBe("$30.00");
    fireEvent.click(screen.getByRole("tab", { name: "Abril" }));
    expect(screen.getByTestId("work-total").textContent).toBe("$500.00");
  });

  it("cerrar la oculta, abre una nueva y el link público pasa siempre a la nueva", async () => {
    config = { ...config, public_sheet_id: "otra" };
    render(<CrmExpandlogy />);
    fireEvent.click(screen.getByText("Cerrar tabla"));
    fireEvent.click(screen.getByText("Cerrar y abrir nueva"));
    await waitFor(() => expect(m.saveSheet).toHaveBeenCalledTimes(2));
    const { id } = m.saveSheet.mock.calls[0][0];
    expect(m.saveSheet).toHaveBeenNthCalledWith(1, { id, isNew: true, name: "Tabla 2" });
    expect(m.saveConfig).toHaveBeenCalledWith({ public_sheet_id: id });
    expect(m.saveSheet).toHaveBeenNthCalledWith(2, { id: "s1", hidden_at: expect.any(String) });
  });

  it("si la nueva no se pudo crear, la tabla no se oculta", async () => {
    m.saveSheet.mockRejectedValueOnce(new Error("x"));
    render(<CrmExpandlogy />);
    fireEvent.click(screen.getByText("Cerrar tabla"));
    fireEvent.click(screen.getByText("Cerrar y abrir nueva"));
    await waitFor(() => expect(m.saveSheet).toHaveBeenCalledTimes(1));
    expect(m.saveConfig).not.toHaveBeenCalled();
  });

  it("las ocultas están en su grupo y siguen siendo editables", async () => {
    sheets = [sheet(), sheet({ id: "s2", name: "Vieja", hidden_at: "2026-04-01T00:00:00Z" })];
    entries = [entry({ sheet_id: "s2" })];
    render(<CrmExpandlogy />);
    expect(screen.queryByRole("tab", { name: "Vieja" })).toBeNull();
    fireEvent.keyDown(screen.getByRole("button", { name: /Ocultos 1/ }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Vieja" }));
    expect(screen.getByTestId("work-total").textContent).toBe("$30.00");
    expect(screen.getByText("Agregar")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Editar Ciclos/ })).toBeTruthy();
  });

  it("Copiar usa la tabla visible en el link, aunque se mire otra", async () => {
    const writeText = vi.fn(async (_: string) => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    sheets = [sheet(), sheet({ id: "s2", name: "Abril" })];
    entries = [entry(), entry({ id: "e2", sheet_id: "s2", kind: "project", minutes: null, amount: 500 })];
    config = { public_token: "abc", public_sheet_id: "s2", payment_url: null };
    render(<CrmExpandlogy />);
    expect(screen.getByTestId("work-total").textContent).toBe("$30.00");
    fireEvent.click(screen.getByRole("button", { name: "Copiar mensaje" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    const text = writeText.mock.calls[0][0];
    expect(text).toContain("/expandlogy/abc\n");
    expect(text).toContain("Total trabajado: $500.00");
    expect(text).toContain("Total sin bonos: $515.00");
  });

  it("el punto de Compartir dice si el link está activo", () => {
    const { unmount } = render(<CrmExpandlogy />);
    expect(screen.getByRole("img", { name: "Link apagado" })).toBeTruthy();
    unmount();
    config = { ...config, public_token: "abc" };
    render(<CrmExpandlogy />);
    expect(screen.getByRole("img", { name: "Link activo" })).toBeTruthy();
  });

  it("Copiar con el link apagado abre Compartir", () => {
    render(<CrmExpandlogy />);
    fireEvent.click(screen.getByRole("button", { name: "Copiar mensaje" }));
    expect(screen.getByRole("switch", { name: "Link público" })).toBeTruthy();
  });

  it("el link de pago se guarda en Compartir", async () => {
    render(<CrmExpandlogy />);
    fireEvent.click(screen.getByText("Compartir"));
    fireEvent.change(screen.getByLabelText(/Link de pago/), { target: { value: "paypal.me/x" } });
    fireEvent.click(screen.getByText("Guardar"));
    await waitFor(() => expect(m.saveConfig).toHaveBeenCalledWith({ payment_url: "https://paypal.me/x" }));
  });

  it("la tabla nueva se crea y pasa a ser la del link público", async () => {
    sheets = [];
    render(<CrmExpandlogy />);
    fireEvent.click(screen.getByText("Crea tu primera tabla"));
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Enero" } });
    fireEvent.click(screen.getByText("Guardar"));
    await waitFor(() => expect(m.saveConfig).toHaveBeenCalled());
    const { id } = m.saveSheet.mock.calls[0][0];
    expect(m.saveSheet).toHaveBeenCalledWith({ id, isNew: true, name: "Enero" });
    expect(m.saveConfig).toHaveBeenCalledWith({ public_sheet_id: id });
  });

  it("avisa si falta la tarifa de un año", () => {
    entries = [entry({ work_date: "2025-03-01" })];
    render(<CrmExpandlogy />);
    expect(screen.getByText(/Falta la tarifa: hora normal 2025/)).toBeTruthy();
  });

  it("rechaza un link de pago inválido", () => {
    render(<CrmExpandlogy />);
    fireEvent.click(screen.getByText("Compartir"));
    fireEvent.change(screen.getByLabelText(/Link de pago/), { target: { value: "javascript:alert(1)" } });
    expect(screen.getByText("Ese link no es válido")).toBeTruthy();
    expect((screen.getByText("Guardar") as HTMLButtonElement).disabled).toBe(true);
  });
});
