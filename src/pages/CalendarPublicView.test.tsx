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
  beforeEach(() => invoke.mockReset());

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

  it("muestra un aviso claro cuando el link está desactivado", async () => {
    invoke.mockResolvedValue({ data: null, error: { context: { status: 404 } } });
    open();
    expect(await screen.findByText("Este link no está disponible")).toBeInTheDocument();
  });
});
