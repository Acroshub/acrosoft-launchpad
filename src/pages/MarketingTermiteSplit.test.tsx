import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MARKETING_TERMITE_SPLIT_KEY, resolveMarketingTermiteSplit } from "@/lib/marketingTermiteSplit";
import { MARKETING_TREE_SPLIT_KEY } from "@/lib/marketingTreeSplit";
import type { ComponentType } from "react";

const px = vi.hoisted(() => ({ init: vi.fn(), track: vi.fn() }));
vi.mock("@/lib/metaPixel", () => ({ initMetaPixel: px.init, trackMetaEvent: px.track }));
vi.mock("@/lib/noindex", () => ({ addNoindex: vi.fn(() => () => {}) }));
vi.setConfig({ testTimeout: 20000 });

const VISITOR = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
let Split: ComponentType;
const fetchMock = vi.fn();
const calls = () => fetchMock.mock.calls.map(([, init]) => JSON.parse((init as { body: string }).body) as Record<string, unknown>);

async function load(search: string, saved?: "normal" | "pasos") {
  vi.resetModules();
  sessionStorage.clear();
  localStorage.clear();
  if (saved) localStorage.setItem(MARKETING_TERMITE_SPLIT_KEY, JSON.stringify({ variant: saved, visitorId: VISITOR }));
  window.history.replaceState({}, "", `/marketing-termite${search}`);
  ({ default: Split } = await import("./MarketingTermiteSplit"));
}

beforeEach(() => {
  px.init.mockClear(); px.track.mockClear(); fetchMock.mockReset();
  fetchMock.mockImplementation(async () => ({ status: 200, json: async () => ({ ok: true }) }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const next = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (ph: string, value: string) => fireEvent.change(screen.getByPlaceholderText(ph), { target: { value } });

describe("/marketing-termite como split test", () => {
  it("sortea 50/50, recuerda la versión y no comparte la memoria con /marketing-tree", () => {
    localStorage.clear();
    expect(MARKETING_TERMITE_SPLIT_KEY).not.toBe(MARKETING_TREE_SPLIT_KEY);
    expect(resolveMarketingTermiteSplit("", () => 0.2).variant).toBe("normal");
    expect(resolveMarketingTermiteSplit("", () => 0.9).variant).toBe("normal"); // ya guardada
    expect(localStorage.getItem(MARKETING_TREE_SPLIT_KEY)).toBeNull();
    localStorage.clear();
    expect(resolveMarketingTermiteSplit("", () => 0.9).variant).toBe("pasos");
  });

  it("pasos: 3 pantallas en orden, sin la lista de Acros hasta la tercera", async () => {
    await load("", "pasos");
    render(<Split />);
    const root = await screen.findByTestId("steps-root");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("1 MES GRATIS");
    expect(screen.queryByRole("region", { name: "Otras agencias" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Sí quiero más clientes/ })).toBeNull();

    next(/Quiero mi mes gratis/);
    expect(root.getAttribute("data-screen")).toBe("1");
    expect(within(screen.getByRole("region", { name: "Otras agencias" })).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.queryByRole("region", { name: /Acros Software/ })).toBeNull();

    next(/Ver la diferencia/);
    expect(screen.getByRole("region", { name: "Otras agencias" })).toBeTruthy();
    expect(within(screen.getByRole("region", { name: /Acros Software/ })).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByRole("button", { name: /Sí quiero más clientes/ })).toBeTruthy();

    // La visita se cuenta en la función de termite (no en la de tree service).
    await waitFor(() => expect(calls()).toContainEqual({ action: "visit", variant: "pasos", visitor_id: VISITOR }));
    expect(fetchMock.mock.calls[0][0]).toContain("/functions/v1/marketing-termite-request");
    expect(px.track.mock.calls.map((c) => c[0])).toEqual(["PageView", "ViewContent"]); // avanzar de pantalla no manda eventos
    expect(px.track.mock.calls[1][1]).toMatchObject({ ab_variant: "pasos", content_ids: ["marketing-termite"] });
  });

  it("pasos: el formulario y el Lead llevan la versión", async () => {
    await load("", "pasos");
    render(<Split />);
    await screen.findByTestId("steps-root");
    next(/Quiero mi mes gratis/);
    next(/Ver la diferencia/);
    next(/Sí quiero más clientes/);
    type("Ej: Carlos Ramírez", "Carlos Ramírez");
    type("Ej: Ramírez Termite Control", "Ramírez Termite Control");
    type("Ej: Houston, TX 77002", "Phoenix, AZ 85004");
    type("713 555 0101", "602 555 0101");
    next(/Pedir mi mes de marketing gratis/);
    await screen.findByTestId("marketing-pedido-recibido");
    expect(calls().find((c) => c.location)).toMatchObject({ variant: "pasos" });
    await waitFor(() => expect(px.track.mock.calls.find((c) => c[0] === "Lead")?.[1]).toMatchObject({ ab_variant: "pasos", content_ids: ["marketing-termite"] }));
  });

  it("normal: ve la tabla de una pantalla y cuenta su visita", async () => {
    await load("", "normal");
    render(<Split />);
    await screen.findByRole("table");
    expect(screen.queryByTestId("steps-root")).toBeNull();
    await waitFor(() => expect(calls()).toContainEqual({ action: "visit", variant: "normal", visitor_id: VISITOR }));
  });

  it("?v=pasos fuerza la versión sin contar la visita ni etiquetar", async () => {
    await load("?v=pasos");
    render(<Split />);
    await screen.findByTestId("steps-root");
    await waitFor(() => expect(px.track).toHaveBeenCalled());
    expect(calls().some((c) => c.action === "visit")).toBe(false);
    expect(px.track.mock.calls[1][1]).not.toHaveProperty("ab_variant");
    expect(localStorage.getItem(MARKETING_TERMITE_SPLIT_KEY)).toBeNull();
  });
});
