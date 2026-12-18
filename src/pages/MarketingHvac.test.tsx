import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentType } from "react";

const px = vi.hoisted(() => ({ init: vi.fn(), track: vi.fn() }));
vi.mock("@/lib/metaPixel", () => ({ initMetaPixel: px.init, trackMetaEvent: px.track }));
vi.mock("@/lib/noindex", () => ({ addNoindex: vi.fn(() => () => {}) }));

vi.setConfig({ testTimeout: 20000 });

const fetchMock = vi.fn();
let MarketingHvac: ComponentType;

beforeEach(async () => {
  vi.resetModules();
  sessionStorage.clear();
  window.history.replaceState({}, "", "/marketing-hvac");
  px.init.mockClear();
  px.track.mockClear();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ status: 200, json: async () => ({ ok: true }) });
  vi.stubGlobal("fetch", fetchMock);
  ({ default: MarketingHvac } = await import("./MarketingHvac"));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const type = (placeholder: string, value: string) => fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } });
const abrir = () => fireEvent.click(screen.getByRole("button", { name: /Sí quiero más clientes/ }));
const enviar = () => screen.getByRole("button", { name: /Pedir mi mes de marketing gratis/ }) as HTMLButtonElement;
const llenar = () => {
  type("Ej: Carlos Ramírez", "Carlos Ramírez");
  type("Ej: Ramírez Heating & Air", "Ramírez Heating & Air");
  type("Ej: Houston, TX 77002", "Phoenix, AZ 85004");
  type("713 555 0101", "602 555 0101");
};

describe("/marketing-hvac", () => {
  it("habla de HVAC, sin rastro de tree service ni de termite, y muestra la tabla comparativa", () => {
    render(<MarketingHvac />);
    const h1 = screen.getByRole("heading", { level: 1 }).textContent ?? "";
    expect(h1).toContain("HVAC");
    expect(h1).toContain("1 MES GRATIS");
    expect(document.body.textContent).not.toMatch(/tree|termite/i);
    expect(document.title).toMatch(/HVAC/);
    expect(screen.getAllByRole("row")).toHaveLength(4); // encabezado + 3 comparaciones
  });

  it("el formulario es el mismo: 4 datos en el mismo orden, sin correo, con prefijo +1", () => {
    render(<MarketingHvac />);
    expect(screen.queryByPlaceholderText("Ej: Carlos Ramírez")).toBeNull();
    abrir();
    const campos = Array.from(screen.getByRole("dialog").querySelectorAll(".mt-field > span")).map((s) => s.textContent);
    expect(campos).toEqual(["Nombre y Apellido", "Nombre del Negocio", "Ciudad, Estado y ZIP Code", "Número de WhatsApp"]);
    expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("+1");
    fireEvent.click(enviar());
    expect(screen.getByRole("alert").textContent).toMatch(/nombre/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("guarda en SU función, arma el WhatsApp de HVAC y el Lead lleva el contenido de HVAC", async () => {
    render(<MarketingHvac />);
    abrir();
    llenar();
    fireEvent.click(enviar());
    await screen.findByTestId("marketing-pedido-recibido");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/functions/v1/marketing-hvac-request");
    const { tracking, ...datos } = JSON.parse(init.body);
    expect(datos).toEqual({ name: "Carlos Ramírez", business: "Ramírez Heating & Air", location: "Phoenix, AZ 85004", whatsapp: "+1 602 555 0101" });
    expect(tracking.url).toContain("/marketing-hvac");

    const wa = new URL((screen.getByTestId("confirmar-whatsapp") as HTMLAnchorElement).href);
    expect(wa.host + wa.pathname).toBe("wa.me/59157697071");
    const msg = wa.searchParams.get("text")!;
    expect(msg).toContain("negocio de HVAC");
    expect(msg).not.toMatch(/tree|termite/i);
    for (const dato of ["Carlos Ramírez", "Ramírez Heating & Air", "Phoenix, AZ 85004", "+1 602 555 0101"]) expect(msg).toContain(dato);

    await waitFor(() => expect(px.track.mock.calls.filter((c) => c[0] === "Lead")).toHaveLength(1));
    const lead = px.track.mock.calls.find((c) => c[0] === "Lead")!;
    expect(lead[1]).toMatchObject({ content_ids: ["marketing-hvac"], content_category: "marketing" });
    expect(lead[2]).toBe(tracking.event_id);
    // PageView y ViewContent también salen con el contenido de HVAC.
    expect(px.track.mock.calls.find((c) => c[0] === "ViewContent")?.[1]).toMatchObject({ content_ids: ["marketing-hvac"] });
  });

  it("usa el pixel de HVAC (el de /website-hvac), nunca el de tree service, y no manda nada a la Conversions API", async () => {
    const HVAC_PIXEL = "4563434847244973";
    render(<MarketingHvac />);
    expect(px.init).toHaveBeenCalledWith(HVAC_PIXEL);
    expect(px.init).not.toHaveBeenCalledWith("1013028214851437");
    abrir();
    llenar();
    fireEvent.click(enviar());
    await screen.findByTestId("marketing-pedido-recibido");
    await waitFor(() => expect(px.track.mock.calls.filter((c) => c[0] === "Lead")).toHaveLength(1));
    // PageView, ViewContent y Lead: todos van SOLO a ese pixel (4.º argumento).
    for (const nombre of ["PageView", "ViewContent", "Lead"]) {
      expect(px.track.mock.calls.find((c) => c[0] === nombre)?.[3], nombre).toBe(HVAC_PIXEL);
    }
    // Sin Conversions API: el servidor recibe el pedido, no hay llamadas a Meta desde el navegador.
    expect(fetchMock.mock.calls.every(([url]) => String(url).includes("/functions/v1/marketing-hvac-request"))).toBe(true);
  });

  it("Contact: sale una sola vez, cuando toca «Confirmar» por WhatsApp (no al guardar el formulario)", async () => {
    render(<MarketingHvac />);
    abrir();
    llenar();
    fireEvent.click(enviar());
    await screen.findByTestId("marketing-pedido-recibido");
    expect(px.track.mock.calls.filter((c) => c[0] === "Contact")).toHaveLength(0);

    const wa = screen.getByTestId("confirmar-whatsapp");
    wa.addEventListener("click", (e) => e.preventDefault()); // jsdom no abre pestañas
    fireEvent.click(wa);
    fireEvent.click(wa); // «¿No se abrió?»: otro toque no repite el evento
    const contactos = px.track.mock.calls.filter((c) => c[0] === "Contact");
    expect(contactos).toHaveLength(1);
    expect(contactos[0][1]).toMatchObject({ content_ids: ["marketing-hvac"], content_category: "marketing" });
    expect(contactos[0][3]).toBe("4563434847244973");
  });

  it("un WhatsApp repetido (already) no manda Lead", async () => {
    fetchMock.mockResolvedValue({ status: 200, json: async () => ({ ok: true, already: true }) });
    render(<MarketingHvac />);
    abrir();
    llenar();
    fireEvent.click(enviar());
    await screen.findByTestId("marketing-pedido-recibido");
    expect(px.track.mock.calls.filter((c) => c[0] === "Lead")).toHaveLength(0);
  });

  it("si falla el guardado muestra el error y no pasa a confirmar", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<MarketingHvac />);
    abrir();
    llenar();
    fireEvent.click(enviar());
    expect((await screen.findByRole("alert")).textContent).toMatch(/No pudimos enviar/);
    expect(screen.queryByTestId("marketing-pedido-recibido")).toBeNull();
  });
});
