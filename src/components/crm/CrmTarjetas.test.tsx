import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach } from "vitest";
import CrmTarjetas from "./CrmTarjetas";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

let cards: Record<string, unknown>[] = [];
const reveal = vi.fn();
const markAdded = vi.fn(async (_: string) => {});
const remove = vi.fn(async (_: string) => {});

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/hooks/useCardSubmissions", () => ({
  useCardSubmissions: () => ({ data: cards, isLoading: false }),
  useCardMutations: () => ({
    reveal: { mutateAsync: reveal, isPending: false },
    markAdded: { mutateAsync: markAdded, isPending: false },
    remove: { mutateAsync: remove, isPending: false },
  }),
}));

const card = (p = {}) => ({
  id: "c1", created_at: new Date().toISOString(), contact_id: "ct1", client_name: "Ana Pérez", business: "Pérez Tree Care", contact: "+1 305 555 0100",
  brand: "visa", last4: "4242", status: "pending", purged_at: null, last_revealed_at: null, reveal_count: 0, ...p,
});
const SECRET = { holder: "ANA PEREZ", number: "4242424242424242", exp_month: 8, exp_year: 2030, cvv: "123", zip: "33101" };

beforeEach(() => { cards = []; reveal.mockReset(); markAdded.mockClear(); remove.mockClear(); });
afterEach(cleanup);

describe("CrmTarjetas", () => {
  it("sin tarjetas invita a copiar el link", () => {
    render(<CrmTarjetas />);
    expect(screen.getByText(/Aquí aparecen las tarjetas/)).toBeTruthy();
  });

  it("la lista solo muestra marca y últimos 4, nunca el número completo", () => {
    cards = [card()];
    render(<CrmTarjetas />);
    expect(screen.getByText(/Visa •••• 4242/)).toBeTruthy();
    expect(screen.getByText("Pendiente")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/4242 4242|4242424242424242/);
  });

  it("filtra por pendientes y agregadas", () => {
    cards = [card(), card({ id: "c2", client_name: "Luis Gómez", status: "added", purged_at: new Date().toISOString() })];
    render(<CrmTarjetas />);
    expect(screen.getByText("Ana Pérez")).toBeTruthy();
    expect(screen.queryByText("Luis Gómez")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /Agregadas/ }));
    expect(screen.getByText("Luis Gómez")).toBeTruthy();
    expect(screen.queryByText("Ana Pérez")).toBeNull();
  });

  it("ver los datos pide el descifrado, muestra cada campo y se oculta con «Ocultar»", async () => {
    cards = [card()];
    reveal.mockResolvedValue(SECRET);
    render(<CrmTarjetas />);
    fireEvent.click(screen.getByRole("button", { name: /Abrir tarjeta de Ana Pérez/ }));
    expect(screen.queryByText("4242 4242 4242 4242")).toBeNull(); // nada se descifra hasta que lo pides
    fireEvent.click(screen.getByRole("button", { name: /Ver datos de la tarjeta/ }));
    await waitFor(() => expect(screen.getByText("4242 4242 4242 4242")).toBeTruthy());
    expect(reveal).toHaveBeenCalledWith("c1");
    expect(screen.getByText("08/30")).toBeTruthy();
    expect(screen.getByText("123")).toBeTruthy();
    expect(screen.getByText("33101")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Ocultar/ }));
    expect(screen.queryByText("4242 4242 4242 4242")).toBeNull();
  });

  it("copia el número sin espacios", async () => {
    cards = [card()];
    reveal.mockResolvedValue(SECRET);
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    render(<CrmTarjetas />);
    fireEvent.click(screen.getByRole("button", { name: /Abrir tarjeta de Ana Pérez/ }));
    fireEvent.click(screen.getByRole("button", { name: /Ver datos de la tarjeta/ }));
    await waitFor(() => screen.getByText("4242 4242 4242 4242"));
    fireEvent.click(screen.getByRole("button", { name: "Copiar Número" }));
    expect(writeText).toHaveBeenCalledWith("4242424242424242");
  });

  it("«Ya la agregué» marca la tarjeta y borra los datos", async () => {
    cards = [card()];
    render(<CrmTarjetas />);
    fireEvent.click(screen.getByRole("button", { name: /Abrir tarjeta de Ana Pérez/ }));
    fireEvent.click(screen.getByRole("button", { name: "Ya la agregué" }));
    await waitFor(() => expect(markAdded).toHaveBeenCalledWith("c1"));
  });

  it("eliminar pide un segundo toque", async () => {
    cards = [card()];
    render(<CrmTarjetas />);
    fireEvent.click(screen.getByRole("button", { name: /Abrir tarjeta de Ana Pérez/ }));
    fireEvent.click(screen.getByRole("button", { name: "Eliminar" }));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Toca otra vez/ }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith("c1"));
  });

  it("«Ver contacto» abre el contacto al que pertenece la tarjeta", () => {
    cards = [card()];
    const onNavigateToContact = vi.fn();
    render(<CrmTarjetas onNavigateToContact={onNavigateToContact} />);
    fireEvent.click(screen.getByRole("button", { name: /Abrir tarjeta de Ana Pérez/ }));
    fireEvent.click(screen.getByRole("button", { name: /Ver contacto/ }));
    expect(onNavigateToContact).toHaveBeenCalledWith("ct1");
  });

  it("una tarjeta sin contacto (WhatsApp que no coincidió con nadie) no ofrece «Ver contacto»", () => {
    cards = [card({ contact_id: null, client_name: "Sin contacto" })];
    render(<CrmTarjetas onNavigateToContact={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Abrir tarjeta de Sin contacto/ }));
    expect(screen.queryByRole("button", { name: /Ver contacto/ })).toBeNull();
    expect(screen.getByText("+1 305 555 0100")).toBeTruthy(); // al menos el WhatsApp que dejó
  });

  it("una tarjeta ya borrada no ofrece ver los datos", () => {
    cards = [card({ status: "pending", purged_at: new Date().toISOString() })];
    render(<CrmTarjetas />);
    fireEvent.click(screen.getByRole("radio", { name: /Agregadas/ }));
    fireEvent.click(screen.getByRole("button", { name: /Abrir tarjeta de Ana Pérez/ }));
    expect(screen.queryByRole("button", { name: /Ver datos de la tarjeta/ })).toBeNull();
    expect(screen.getByText(/se borraron solos/)).toBeTruthy();
  });
});
