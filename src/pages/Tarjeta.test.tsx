import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, useLocation } from "react-router-dom";
import Tarjeta from "./Tarjeta";

vi.mock("@/lib/noindex", () => ({ addNoindex: vi.fn(() => () => {}) }));
vi.setConfig({ testTimeout: 20000 });

const SUB = "6f1c2c3a-8f4e-4c1b-9d57-2f7a5a0b9c11"; // id del envío del onboarding

const FINAL = "/onboarding-acros?listo=1"; // pantalla final del onboarding

/** Muestra a dónde navegó la página. */
const Where = () => { const l = useLocation(); return <p data-testid="where">{l.pathname}{l.search}</p>; };
const where = () => screen.getByTestId("where").textContent;

const fetchMock = vi.fn();
const open = (search = `?s=${SUB}`) => {
  window.history.replaceState({}, "", `/tarjeta${search}`);
  return render(<MemoryRouter initialEntries={["/tarjeta"]}><Tarjeta /><Where /></MemoryRouter>);
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: true }) });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const SI = /Sí, quiero guardar la tarjeta ahora/;
/** Dice «sí» en la pantalla de decisión: recién ahí aparece el formulario. */
const decirSi = () => fireEvent.click(screen.getByRole("button", { name: SI }));
const PROPIA = /Yo pagaré los anuncios con mi tarjeta/;
const DEPOSITO = /Prefiero depositar a Acros Software/;
/** Abre la página y, si viene del onboarding, elige «Yo pagaré con mi tarjeta»: queda en la pantalla de decisión. */
const openIntro = (search?: string) => {
  const r = open(search);
  const propia = screen.queryByRole("button", { name: PROPIA });
  if (propia) fireEvent.click(propia);
  return r;
};
/** Abre la página y pasa directo al formulario. */
const openForm = (search?: string) => { const r = openIntro(search); decirSi(); return r; };
const omitir = () => fireEvent.click(screen.getByRole("button", { name: "Omitir" }));

const text = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const guardar = () => fireEvent.click(screen.getByRole("button", { name: /Guardar de forma segura/ }));

/** Tarjeta de prueba pública (no es una tarjeta real). */
const llenar = () => {
  text("Nombre en la tarjeta", "Ana Perez");
  text(/Número de la tarjeta/, "4242424242424242");
  text("Vencimiento", "0830");
  text("CVV", "123");
  text(/Código postal/, "33101");
};

describe("/tarjeta · contenido", () => {
  it("el título dice que es para pagar anuncios en Facebook o Google, con sus logos", () => {
    openIntro();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Guarda tu tarjeta para pagar tus anuncios en Facebook o Google");
    const logos = screen.getByLabelText("Facebook o Google");
    expect(logos.textContent).toMatch(/Facebook/);
    expect(logos.textContent).toMatch(/Google/);
    expect(logos.querySelectorAll("svg")).toHaveLength(2);
    expect(document.title).toMatch(/Método de pago/);
  });

  it("los logos de Facebook y Google son solo logos: sin borde, fondo, sombra ni nada que parezca botón", () => {
    openIntro();
    const logos = screen.getByLabelText("Facebook o Google");
    expect(logos.querySelector("button, a, [role=button]")).toBeNull();
    expect(logos.innerHTML).not.toMatch(/border|shadow|bg-|rounded|hover:|cursor-pointer/);
  });

  it("explica que es seguro, que no es una compra y que no es un pago a Acros Software", () => {
    openIntro();
    const t = document.body.textContent ?? "";
    expect(t).toMatch(/Tus datos están protegidos/);
    expect(t).toMatch(/Esto no es una compra/);
    expect(t).toMatch(/ningún cargo ni se debita dinero/);
    expect(t).toMatch(/primer mes de servicio sigue siendo \$0/);
    expect(t).toMatch(/método de pago de tus anuncios/);
    expect(t).toMatch(/el dinero va directo a Facebook o Google, no a Acros Software/);
  });

  it("no dice que solo Acros Software puede ver los datos", () => {
    openIntro();
    expect(document.body.textContent).not.toMatch(/solo acros software|puede verlos|acceso privado/i);
  });

  it("los sellos van en una sola fila, sin certificaciones de terceros", () => {
    openIntro();
    const items = screen.getByRole("region", { name: "Sellos de seguridad" }).querySelectorAll("ul > li");
    expect(items).toHaveLength(4);
    expect(document.body.textContent).not.toMatch(/PCI|Norton|McAfee|Verified by|certificad/i);
  });

  it("solo pide los datos de la tarjeta (nada de nombre, negocio ni plataforma) cuando viene del onboarding", () => {
    openForm();
    expect(screen.queryByLabelText("Nombre y apellido")).toBeNull();
    expect(screen.queryByLabelText("Nombre de tu negocio")).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(document.querySelector('input[type="tel"]')).toBeNull(); // el teléfono tampoco: se sabe por el onboarding
    ["Nombre en la tarjeta", /Número de la tarjeta/, "Vencimiento", "CVV", /Código postal/].forEach((l) => expect(screen.getByLabelText(l)).toBeTruthy());
  });

  it("el botón del formulario dice «Guardar de forma segura»", () => {
    openForm();
    expect(screen.getByRole("button", { name: "Guardar de forma segura" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Enviar/ })).toBeNull();
  });
});

describe("/tarjeta · ¿cómo pagarás tus anuncios? (primera pantalla desde el onboarding)", () => {
  it("desde el onboarding empieza preguntando cómo se pagarán los anuncios, sin formulario ni «Omitir»", () => {
    open();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("¿Cómo pagarás tus anuncios en Facebook o Google?");
    expect(screen.getByLabelText("Facebook o Google").querySelectorAll("svg")).toHaveLength(2);
    expect(screen.getByText(/Tu onboarding ya se envió/)).toBeTruthy();
    expect(screen.getByRole("button", { name: PROPIA })).toBeTruthy();
    expect(screen.getByRole("button", { name: DEPOSITO })).toBeTruthy();
    expect(document.querySelector("form")).toBeNull();
    expect(document.querySelector("input")).toBeNull();
    expect(screen.queryByRole("button", { name: "Omitir" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Resumen" })).toBeNull();
  });

  it("«Yo pagaré con mi tarjeta» sigue a la decisión (guardar ahora u omitir)", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: PROPIA }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Guarda tu tarjeta para pagar tus anuncios en Facebook o Google");
    expect(screen.getByRole("button", { name: SI })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Omitir" })).toBeTruthy();
  });

  it("«Prefiero depositar a Acros Software» no pide tarjeta: va a la pantalla final del onboarding sin enviar nada", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: DEPOSITO }));
    expect(where()).toBe(FINAL);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("desde la decisión se puede volver a esta pregunta", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: PROPIA }));
    fireEvent.click(screen.getByRole("button", { name: /Volver/ }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("¿Cómo pagarás tus anuncios en Facebook o Google?");
  });

  it("con un link suelto el recorrido es el mismo, solo sin el aviso del onboarding", () => {
    open("");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("¿Cómo pagarás tus anuncios en Facebook o Google?");
    expect(screen.queryByText(/Tu onboarding ya se envió/)).toBeNull();
    expect(screen.getByRole("button", { name: PROPIA })).toBeTruthy();
    expect(screen.getByRole("button", { name: DEPOSITO })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: PROPIA }));
    expect(screen.getByRole("button", { name: SI })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Omitir" })).toBeTruthy();
  });
});

describe("/tarjeta · pantalla de decisión (antes del formulario)", () => {
  it("al entrar NO se ve el formulario: solo la decisión", () => {
    openIntro();
    expect(screen.getByText(/Tu onboarding ya se envió/)).toBeTruthy();
    expect(document.querySelector("form")).toBeNull();
    expect(document.querySelector("input")).toBeNull();
    expect(screen.queryByRole("button", { name: /Guardar de forma segura/ })).toBeNull();
    expect(screen.getByRole("button", { name: SI })).toBeTruthy();
  });

  it("no muestra un resumen de compra ni «Total a pagar hoy $0» (daba a entender un cobro automático del servicio)", () => {
    openIntro();
    expect(screen.queryByRole("region", { name: "Resumen" })).toBeNull();
    expect(document.body.textContent).not.toMatch(/Total a pagar|Servicio de Acros Software|Primer mes/);
  });

  it("el formulario tampoco muestra «Total a pagar hoy»", () => {
    openForm();
    expect(document.body.textContent).not.toMatch(/Total a pagar/);
  });

  it("«Sí, quiero guardar la tarjeta ahora» va marcado como recomendado y dice por qué", () => {
    openIntro();
    const opcion = screen.getByRole("button", { name: SI }).parentElement!;
    expect(opcion.textContent).toMatch(/Recomendado/);
    expect(opcion.textContent).toMatch(/evitas mandar fotos, dictarla por teléfono o coordinar reuniones después/);
  });

  it("desde el onboarding hay dos opciones: guardar ahora y «Omitir» (después de la recomendada)", () => {
    openIntro();
    const si = screen.getByRole("button", { name: SI });
    const omitir = screen.getByRole("button", { name: "Omitir" });
    expect(si.compareDocumentPosition(omitir) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("al decir que sí aparece el formulario y desaparece la decisión", () => {
    openIntro();
    decirSi();
    expect(document.querySelector("form")).not.toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Datos de tu tarjeta");
    expect(screen.queryByRole("button", { name: SI })).toBeNull();
    expect(screen.queryByRole("button", { name: "Omitir" })).toBeNull();
    expect(screen.getByRole("region", { name: "Sellos de seguridad" })).toBeTruthy();
    expect(window.scrollTo).toHaveBeenCalled();
  });

  it("en el formulario se puede «Volver» a decidir sin perder lo escrito", () => {
    openIntro();
    decirSi();
    text("Nombre en la tarjeta", "Ana Perez");
    fireEvent.click(screen.getByRole("button", { name: /Volver/ }));
    expect(document.querySelector("form")).toBeNull();
    expect(screen.getByRole("button", { name: SI })).toBeTruthy();
    decirSi();
    expect((screen.getByLabelText("Nombre en la tarjeta") as HTMLInputElement).value).toBe("Ana Perez");
  });
});

describe("/tarjeta · envío", () => {
  it("no envía nada si faltan datos y marca los campos", () => {
    openForm();
    guardar();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getAllByRole("alert").length).toBe(5);
  });

  it("no deja enviar un número con error de dedo ni una tarjeta vencida", () => {
    openForm();
    llenar();
    text(/Número de la tarjeta/, "4242424242424241");
    guardar();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText("Revisa el número de la tarjeta")).toBeTruthy();

    text(/Número de la tarjeta/, "4242424242424242");
    text("Vencimiento", "0120");
    guardar();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText("La tarjeta está vencida")).toBeTruthy();
  });

  it("da formato mientras se escribe: grupos de 4 y MM/AA", () => {
    openForm();
    text(/Número de la tarjeta/, "4242424242424242");
    text("Vencimiento", "0830");
    expect((screen.getByLabelText(/Número de la tarjeta/) as HTMLInputElement).value).toBe("4242 4242 4242 4242");
    expect((screen.getByLabelText("Vencimiento") as HTMLInputElement).value).toBe("08/30");
    expect(screen.getAllByText("Visa").length).toBeGreaterThan(0);
  });

  it("desde el onboarding manda el número sin espacios y el id del envío, y pasa a la pantalla final del onboarding", async () => {
    openForm();
    llenar();
    guardar();
    await waitFor(() => expect(where()).toBe(FINAL));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/functions\/v1\/card-submit$/);
    expect(JSON.parse(init.body)).toEqual({
      holder: "Ana Perez", number: "4242424242424242", exp_month: 8, exp_year: 2030, cvv: "123", zip: "33101", submission_id: SUB, hp: "",
    });
    expect(document.body.textContent).not.toMatch(/4242/);
  });

  it("nunca guarda la tarjeta en el navegador", async () => {
    openForm();
    llenar();
    guardar();
    await waitFor(() => expect(where()).toBe(FINAL));
    expect(JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.cookie).not.toMatch(/4242|123/);
  });

  it("si el servidor rechaza, muestra su mensaje y se puede reintentar", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ error: "El número de la tarjeta no es válido" }) });
    openForm();
    llenar();
    guardar();
    await waitFor(() => expect(screen.getByText("El número de la tarjeta no es válido")).toBeTruthy());
    expect(where()).toBe("/tarjeta"); // se queda aquí para corregir
    guardar();
    await waitFor(() => expect(where()).toBe(FINAL));
  });

  it("un fallo de red sale en español", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    openForm();
    llenar();
    guardar();
    await waitFor(() => expect(screen.getByText(/No pudimos guardar tus datos/)).toBeTruthy());
  });
});

describe("/tarjeta · Omitir", () => {
  it("«Omitir» no sale directo: abre un aviso que explica qué implica y ofrece guardar la tarjeta", () => {
    openIntro();
    omitir();
    const aviso = screen.getByRole("alertdialog");
    expect(aviso.textContent).toMatch(/¿Seguro que quieres omitir\?/);
    expect(aviso.textContent).toMatch(/aceptas que la agregarás por tu cuenta/);
    expect(aviso.textContent).toMatch(/reunirte con Daniel/);
    expect(aviso.textContent).toMatch(/Facebook o Google/);
    expect(screen.getByRole("button", { name: "Sí, guardar mi tarjeta ahora" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Omitir de todos modos" })).toBeTruthy();
    expect(where()).toBe("/tarjeta"); // todavía no salió
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("en el aviso, «Omitir de todos modos» lleva a la pantalla final del onboarding sin enviar ni guardar nada", () => {
    openIntro();
    omitir();
    fireEvent.click(screen.getByRole("button", { name: "Omitir de todos modos" }));
    expect(where()).toBe(FINAL);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("en el aviso, «Sí, guardar mi tarjeta ahora» cierra el aviso y muestra el formulario", () => {
    openIntro();
    omitir();
    fireEvent.click(screen.getByRole("button", { name: "Sí, guardar mi tarjeta ahora" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(document.querySelector("form")).not.toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Datos de tu tarjeta");
    expect(where()).toBe("/tarjeta");
  });

  it("cerrar el aviso con Esc deja a la persona en la decisión (no omite)", () => {
    openIntro();
    omitir();
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByRole("button", { name: SI })).toBeTruthy();
    expect(where()).toBe("/tarjeta");
  });

  it("quien vuelve atrás desde el formulario y omite no manda lo que había escrito", () => {
    openIntro();
    decirSi();
    llenar();
    fireEvent.click(screen.getByRole("button", { name: /Volver/ }));
    omitir();
    fireEvent.click(screen.getByRole("button", { name: "Omitir de todos modos" }));
    expect(where()).toBe(FINAL);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("con un link suelto también hay «Omitir» con su aviso, y al confirmar se cierra en esta misma página sin enviar nada", () => {
    openIntro("");
    omitir();
    expect(screen.getByRole("alertdialog").textContent).toMatch(/¿Seguro que quieres omitir\?/);
    fireEvent.click(screen.getByRole("button", { name: "Omitir de todos modos" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Está bien, no guardamos tu tarjeta");
    expect(where()).toBe("/tarjeta"); // no hay pantalla final del onboarding a la que ir
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("con un link suelto, «Sí, guardar mi tarjeta ahora» del aviso abre el formulario (pide además el WhatsApp)", () => {
    openIntro("");
    omitir();
    fireEvent.click(screen.getByRole("button", { name: "Sí, guardar mi tarjeta ahora" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Datos de tu tarjeta");
    expect(document.querySelector('input[type="tel"]')).not.toBeNull();
  });

  it("con un link suelto, «Prefiero depositar a Acros Software» se cierra en esta misma página sin pedir tarjeta", () => {
    open("");
    fireEvent.click(screen.getByRole("button", { name: DEPOSITO }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Perfecto, no necesitas dejar tu tarjeta");
    expect(document.querySelector("form")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("/tarjeta · sin el onboarding", () => {
  it("un link suelto pide además el WhatsApp y lo manda para encontrar al contacto", async () => {
    openForm("");
    expect(screen.queryByText(/Tu onboarding ya se envió/)).toBeNull();
    llenar();
    guardar(); // falta el WhatsApp
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText("Escribe tu número de WhatsApp")).toBeTruthy();

    fireEvent.change(document.querySelector('input[type="tel"]')!, { target: { value: "305 555 0100" } });
    guardar();
    await waitFor(() => expect(screen.getByText(/guardamos tu tarjeta/)).toBeTruthy());
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.contact_phone).toMatch(/305 555 0100/);
    expect("submission_id" in body).toBe(false);
  });

  it("un id inválido en el link se ignora y se pide el WhatsApp", () => {
    openForm("?s=no-es-un-uuid");
    expect(document.querySelector('input[type="tel"]')).not.toBeNull();
  });

  it("si el servidor no reconoce el envío del onboarding (vencido), aparece el WhatsApp sin perder lo escrito", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ error: "Escribe tu número de WhatsApp para saber de quién es la tarjeta.", code: "needs_phone" }) });
    openForm();
    expect(document.querySelector('input[type="tel"]')).toBeNull();
    llenar();
    guardar();
    await waitFor(() => expect(document.querySelector('input[type="tel"]')).not.toBeNull());
    expect(screen.getByText(/para saber de quién es la tarjeta/, { selector: "p" })).toBeTruthy();
    expect((screen.getByLabelText(/Número de la tarjeta/) as HTMLInputElement).value).toBe("4242 4242 4242 4242"); // no se perdió nada
  });
});
