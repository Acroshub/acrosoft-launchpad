import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentType } from "react";

const px = vi.hoisted(() => ({ init: vi.fn(), track: vi.fn() }));
vi.mock("@/lib/metaPixel", () => ({ initMetaPixel: px.init, trackMetaEvent: px.track }));
vi.mock("@/lib/noindex", () => ({ addNoindex: vi.fn(() => () => {}) }));

vi.setConfig({ testTimeout: 20000 });

const fetchMock = vi.fn();
let MarketingCarpentry: ComponentType;

beforeEach(async () => {
  vi.resetModules();
  sessionStorage.clear();
  window.history.replaceState({}, "", "/carpentry");
  px.init.mockClear();
  px.track.mockClear();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ status: 200, json: async () => ({ ok: true }) });
  vi.stubGlobal("fetch", fetchMock);
  ({ default: MarketingCarpentry } = await import("./MarketingCarpentry"));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const type = (placeholder: string, value: string) => fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } });
const abrir = () => fireEvent.click(screen.getByRole("button", { name: /Sí quiero más clientes/ }));
const enviar = () => screen.getByRole("button", { name: /Pedir mi mes de marketing gratis/ }) as HTMLButtonElement;
const llenar = () => {
  type("Ej: Carlos Ramírez", "Carlos Ramírez");
  type("Ej: Ramírez Finish Carpentry", "Ramírez Finish Carpentry");
  type("Ej: Houston, TX 77002", "Phoenix, AZ 85004");
  type("713 555 0101", "602 555 0101");
};

describe("/carpentry", () => {
  it("habla de Finish Carpentry, sin rastro de tree service, termite ni HVAC, y muestra la tabla comparativa", () => {
    render(<MarketingCarpentry />);
    const h1 = screen.getByRole("heading", { level: 1 }).textContent ?? "";
    expect(h1).toContain("Finish Carpentry");
    expect(h1).toContain("1 MES GRATIS");
    expect(document.body.textContent).not.toMatch(/tree|termite|hvac/i);
    expect(document.title).toMatch(/Finish Carpentry/);
    expect(screen.getAllByRole("row")).toHaveLength(4); // encabezado + 3 comparaciones
  });

  it("el formulario es el mismo: 4 datos en el mismo orden, sin correo, con prefijo +1", () => {
    render(<MarketingCarpentry />);
    expect(screen.queryByPlaceholderText("Ej: Carlos Ramírez")).toBeNull();
    abrir();
    const campos = Array.from(screen.getByRole("dialog").querySelectorAll(".mt-field > span")).map((s) => s.textContent);
    expect(campos).toEqual(["Nombre y Apellido", "Nombre del Negocio", "Ciudad, Estado y ZIP Code", "Número de WhatsApp"]);
    expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("+1");
    fireEvent.click(enviar());
    expect(screen.getByRole("alert").textContent).toMatch(/nombre/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("guarda en SU función, arma el WhatsApp de Finish Carpentry ", async () => {
    render(<MarketingCarpentry />);
    abrir();
    llenar();
    fireEvent.click(enviar());
    await screen.findByTestId("marketing-pedido-recibido");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/functions/v1/marketing-carpentry-request");
    const { tracking, ...datos } = JSON.parse(init.body);
    expect(datos).toEqual({ name: "Carlos Ramírez", business: "Ramírez Finish Carpentry", location: "Phoenix, AZ 85004", whatsapp: "+1 602 555 0101" });
    expect(tracking.url).toContain("/carpentry");

    const wa = new URL((screen.getByTestId("confirmar-whatsapp") as HTMLAnchorElement).href);
    expect(wa.host + wa.pathname).toBe("wa.me/59157697071");
    const msg = wa.searchParams.get("text")!;
    expect(msg).toContain("negocio de finish carpentry");
    expect(msg).not.toMatch(/tree|termite|hvac/i);
    for (const dato of ["Carlos Ramírez", "Ramírez Finish Carpentry", "Phoenix, AZ 85004", "+1 602 555 0101"]) expect(msg).toContain(dato);
  });

  it("sin pixel propio todavía: no carga ni comparte el de otro nicho, y no manda ningún evento", async () => {
    render(<MarketingCarpentry />);
    abrir();
    llenar();
    fireEvent.click(enviar());
    await screen.findByTestId("marketing-pedido-recibido");
    const wa = screen.getByTestId("confirmar-whatsapp");
    wa.addEventListener("click", (e) => e.preventDefault()); // jsdom no abre pestañas
    fireEvent.click(wa);
    expect(px.init).not.toHaveBeenCalled();
    expect(px.track).not.toHaveBeenCalled();
  });

  it("si falla el guardado muestra el error y no pasa a confirmar", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<MarketingCarpentry />);
    abrir();
    llenar();
    fireEvent.click(enviar());
    expect((await screen.findByRole("alert")).textContent).toMatch(/No pudimos enviar/);
    expect(screen.queryByTestId("marketing-pedido-recibido")).toBeNull();
  });
});
