import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentType } from "react";

const px = vi.hoisted(() => ({ init: vi.fn(), track: vi.fn() }));
vi.mock("@/lib/metaPixel", () => ({ initMetaPixel: px.init, trackMetaEvent: px.track }));
vi.mock("@/lib/noindex", () => ({ addNoindex: vi.fn(() => () => {}) }));

vi.setConfig({ testTimeout: 20000 });

const fetchMock = vi.fn();
let MarketingTree: ComponentType;

beforeEach(async () => {
  vi.resetModules();
  sessionStorage.clear();
  window.history.replaceState({}, "", "/marketing-tree");
  px.init.mockClear();
  px.track.mockClear();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ status: 200, json: async () => ({ ok: true }) });
  vi.stubGlobal("fetch", fetchMock);
  ({ default: MarketingTree } = await import("./MarketingTree"));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const type = (placeholder: string, value: string) => fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } });
const abrir = () => fireEvent.click(screen.getByRole("button", { name: /Sí quiero más clientes/ }));
const enviar = () => screen.getByRole("button", { name: /Pedir mi mes de marketing gratis/ }) as HTMLButtonElement;
const llenar = () => {
  type("Ej: Carlos Ramírez", "Carlos Ramírez");
  type("Ej: Ramírez Tree Service", "Ramírez Tree Service");
  type("Ej: Houston, TX 77002", "Houston, TX 77002");
  type("713 555 0101", "713 555 0101");
};

describe("/marketing-tree", () => {
  it("muestra el titular, la tabla comparativa y el formulario solo al tocar el botón", () => {
    render(<MarketingTree />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("1 MES GRATIS");
    expect(screen.getAllByRole("row")).toHaveLength(4); // encabezado + 3 comparaciones
    expect(screen.queryByPlaceholderText("Ej: Carlos Ramírez")).toBeNull();
    abrir();
    expect(screen.getByPlaceholderText("Ej: Carlos Ramírez")).toBeTruthy();
  });

  it("pide 4 datos en orden, sin correo", () => {
    render(<MarketingTree />);
    abrir();
    const campos = Array.from(screen.getByRole("dialog").querySelectorAll(".mt-field > span")).map((s) => s.textContent);
    expect(campos).toEqual(["Nombre y Apellido", "Nombre del Negocio", "Ciudad, Estado y ZIP Code", "Número de WhatsApp"]);
  });

  it("el prefijo del teléfono es +1 (Estados Unidos) y con datos incompletos avisa qué falta sin enviar nada", () => {
    render(<MarketingTree />);
    abrir();
    expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("+1");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(enviar());
    expect(screen.getByRole("alert").textContent).toMatch(/nombre/i);
    llenar();
    type("Ej: Houston, TX 77002", "");
    fireEvent.click(enviar());
    expect(screen.getByRole("alert").textContent).toMatch(/ciudad, estado y ZIP/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("guarda en el CRM, arma el WhatsApp con los datos y cuenta un solo Lead", async () => {
    render(<MarketingTree />);
    abrir();
    llenar();
    fireEvent.click(enviar());
    await screen.findByTestId("marketing-pedido-recibido");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/functions/v1/marketing-tree-request");
    const sent = JSON.parse(init.body);
    const { tracking, ...datos } = sent;
    expect(datos).toEqual({ name: "Carlos Ramírez", business: "Ramírez Tree Service", location: "Houston, TX 77002", whatsapp: "+1 713 555 0101" });
    // Conversions API: el servidor recibe el MISMO event_id con el que sale el Lead del pixel (así Meta deduplica).
    expect(tracking.event_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(tracking.url).toContain("/marketing-tree");

    const wa = new URL((screen.getByTestId("confirmar-whatsapp") as HTMLAnchorElement).href);
    expect(wa.host + wa.pathname).toBe("wa.me/59157697071");
    const msg = wa.searchParams.get("text")!;
    for (const dato of ["Carlos Ramírez", "Ramírez Tree Service", "Houston, TX 77002", "+1 713 555 0101"]) expect(msg).toContain(dato);

    await waitFor(() => expect(px.track.mock.calls.filter((c) => c[0] === "Lead")).toHaveLength(1));
    expect(px.track.mock.calls.find((c) => c[0] === "Lead")?.[2]).toBe(tracking.event_id);
  });

  it("coincidencia avanzada: antes del Lead vuelve a iniciar el pixel con los datos de la persona", async () => {
    const fbq = vi.fn();
    (window as unknown as { fbq: unknown }).fbq = fbq;
    try {
      render(<MarketingTree />);
      abrir();
      llenar();
      fireEvent.click(enviar());
      await screen.findByTestId("marketing-pedido-recibido");
      await waitFor(() => expect(px.track.mock.calls.filter((c) => c[0] === "Lead")).toHaveLength(1));
      expect(fbq).toHaveBeenCalledWith("init", "1013028214851437", {
        fn: "carlos", ln: "ramírez", ph: "17135550101", country: "us", ct: "houston", st: "tx", zp: "77002",
      });
    } finally { delete (window as unknown as { fbq?: unknown }).fbq; }
  });

  it("un WhatsApp repetido (already) no manda Lead", async () => {
    fetchMock.mockResolvedValue({ status: 200, json: async () => ({ ok: true, already: true }) });
    render(<MarketingTree />);
    abrir();
    llenar();
    fireEvent.click(enviar());
    await screen.findByTestId("marketing-pedido-recibido");
    expect(px.track.mock.calls.filter((c) => c[0] === "Lead")).toHaveLength(0);
  });

  it("si falla el guardado muestra el error y no pasa a confirmar", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<MarketingTree />);
    abrir();
    llenar();
    fireEvent.click(enviar());
    expect((await screen.findByRole("alert")).textContent).toMatch(/No pudimos enviar/);
    expect(screen.queryByTestId("marketing-pedido-recibido")).toBeNull();
  });
});
