import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import CalendarPublicView from "./CalendarPublicView";

const invoke = vi.fn();
vi.mock("@/lib/supabase", () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));

const token = "a".repeat(64);
const open = (query = "") => render(
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter initialEntries={[`/calendario/${token}${query}`]}>
      <Routes><Route path="/calendario/:token" element={<CalendarPublicView />} /></Routes>
    </MemoryRouter>
  </QueryClientProvider>,
);

describe("vista pública del calendario", () => {
  beforeEach(() => {
    invoke.mockReset();
    localStorage.clear();
  });

  it("el link corto /c/<código> abre el mismo calendario y pide el código, no el token", async () => {
    invoke.mockResolvedValue({
      error: null,
      data: {
        calendar: { name: "Book", businessName: "Geo Tree Service", logoUrl: null, duration_min: 30, availability: null, timezone: "America/Los_Angeles", language: "en" },
        appointments: [],
        blockedSlots: [],
      },
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/c/k7m2q9xp"]}>
          <Routes><Route path="/c/:code" element={<CalendarPublicView />} /></Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Geo Tree Service")).toBeInTheDocument();
    const body = invoke.mock.calls[0][1].body;
    expect(body).toEqual(expect.objectContaining({ code: "k7m2q9xp" }));
    expect(body).not.toHaveProperty("token");
  });

  it("abre la cita del link con su texto para copiar y sin acciones de edición", async () => {
    invoke.mockResolvedValue({
      error: null,
      data: {
        calendar: { name: "Book", businessName: "Geo Tree Service", logoUrl: null, duration_min: 30, availability: null, timezone: "America/Los_Angeles", language: "en" },
        appointments: [{ id: "c1", date: "2026-12-10", hour: 10, minute: 0, duration_min: 30, name: "John Doe", answers: [{ label: "Street Address", value: "12 Oak St" }] }],
        blockedSlots: [],
      },
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    open("?cita=c1&fecha=2026-12-10");

    expect(await screen.findByText("Geo Tree Service")).toBeInTheDocument();
    expect(screen.getAllByText(/Street Address: 12 Oak St/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("button", { name: /Copiar/ })[0]);
    expect(writeText).toHaveBeenCalledWith("Street Address: 12 Oak St\n\nDate: Thursday, December 10, 2026\nTime: 10:00 AM");
    expect(screen.queryByText(/Nueva cita|Eliminar|Editar|Reservar tiempo/)).toBeNull();
    expect(invoke).toHaveBeenCalledWith("calendar-public-view", { body: expect.objectContaining({ token }) });
  });

  it("pide la contraseña, avisa si está mal y, al acertar, recuerda el dispositivo", async () => {
    const denied = (body: unknown) => ({ data: null, error: { context: { status: 401, json: () => Promise.resolve(body) } } });
    invoke.mockImplementation((_name: string, { body }: { body: { action?: string; password?: string; session?: string } }) => {
      if (body.action === "unlock") {
        return Promise.resolve(body.password === "robles2026" ? { data: { session: "s".repeat(64) }, error: null } : denied({}));
      }
      if (!body.session) return Promise.resolve(denied({ error: "password_required", calendar: { businessName: "Geo Tree Service" } }));
      return Promise.resolve({
        error: null,
        data: {
          calendar: { name: "Book", businessName: "Geo Tree Service", logoUrl: null, duration_min: 30, availability: null, timezone: null, language: "en" },
          appointments: [], blockedSlots: [],
        },
      });
    });
    open();

    const input = await screen.findByLabelText("Contraseña");
    expect(screen.queryByText(/Solo lectura/)).toBeNull();
    fireEvent.change(input, { target: { value: "otra-cosa" } });
    fireEvent.click(screen.getByRole("button", { name: "Ver calendario" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Contraseña incorrecta");

    fireEvent.change(input, { target: { value: "robles2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Ver calendario" }));
    expect(await screen.findByText(/Solo lectura/)).toBeInTheDocument();
    expect(localStorage.getItem(`calendar_view_session:${token}`)).toBe("s".repeat(64));
  });

  it("muestra un aviso claro cuando el link está desactivado", async () => {
    invoke.mockResolvedValue({ data: null, error: { context: { status: 404 } } });
    open();
    expect(await screen.findByText("Este link no está disponible")).toBeInTheDocument();
  });
});
