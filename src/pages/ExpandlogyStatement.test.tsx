import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ExpandlogyStatement from "./ExpandlogyStatement";

const rpc = vi.fn();
vi.mock("@/lib/supabase", () => ({ supabasePublic: { rpc: (...a: unknown[]) => rpc(...a) } }));

const open = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={["/expandlogy/abc"]}>
      <Routes><Route path="/expandlogy/:token" element={<ExpandlogyStatement />} /></Routes>
    </MemoryRouter>
  </QueryClientProvider>,
);
const statement = {
  name: "Marzo",
  payment_url: "https://pay.example.com/x",
  rates: [{ year: 2026, normal_rate: 20, overtime_rate: 30 }],
  entries: [
    { work_date: "2026-03-01", job: "Ciclos Todoist", description: "Descripción en Slack", kind: "normal", minutes: 90, amount: null },
    { work_date: "2026-03-02", job: "Landing", description: "", kind: "project", minutes: null, amount: 1200 },
  ],
};
beforeEach(() => rpc.mockReset());

describe("ExpandlogyStatement", () => {
  it("muestra el total y el botón que lleva al link de pago, sin nada editable", async () => {
    rpc.mockResolvedValue({ data: statement, error: null });
    open();
    const pay = await screen.findByRole("link", { name: /Pagar \$1,230\.00/ });
    expect(pay.getAttribute("href")).toBe("https://pay.example.com/x");
    expect(rpc).toHaveBeenCalledWith("get_work_statement", { p_token: "abc" });
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
  });

  it("sin link de pago no hay botón", async () => {
    rpc.mockResolvedValue({ data: { ...statement, payment_url: null }, error: null });
    open();
    await screen.findByText("Detalle");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("con un link apagado avisa", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    open();
    expect(await screen.findByText("Este link no está disponible")).toBeTruthy();
  });
});
