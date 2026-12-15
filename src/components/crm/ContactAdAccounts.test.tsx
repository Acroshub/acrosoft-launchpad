import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ContactAdAccounts from "./ContactAdAccounts";

const state = vi.hoisted(() => ({
  accounts: [] as { id: string; platform: "facebook" | "google"; url: string; contact_id: string; user_id: string; created_at: string }[],
  save: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("@/hooks/useCrmData", () => ({
  useContactAdAccounts: () => ({ data: state.accounts, isLoading: false }),
  useSaveContactAdAccount: () => ({ mutateAsync: state.save, isPending: false }),
  useDeleteContactAdAccount: () => ({ mutateAsync: state.remove, isPending: false }),
}));

const row = (id: string, platform: "facebook" | "google", url: string) => ({ id, platform, url, contact_id: "c1", user_id: "u1", created_at: "2026-12-15" });
const renderIt = (canEdit = true) => render(<ContactAdAccounts contactId="c1" userId="u1" canEdit={canEdit} />);

describe("Cuentas publicitarias del cliente SaaS", () => {
  beforeEach(() => {
    state.accounts = [];
    state.save.mockReset().mockResolvedValue({});
    state.remove.mockReset().mockResolvedValue({});
  });
  afterEach(cleanup);

  it("lista varias cuentas, de Facebook y de Google, con su link", () => {
    state.accounts = [row("a", "facebook", "https://adsmanager.facebook.com/x"), row("b", "google", "https://ads.google.com/y"), row("c", "google", "https://ads.google.com/z")];
    renderIt();
    expect(screen.getByText("Cuentas publicitarias")).toBeTruthy();
    expect(screen.getAllByText("Google Ads")).toHaveLength(2);
    expect(screen.getByText("Facebook Ads")).toBeTruthy();
    expect(screen.getByRole("link", { name: "adsmanager.facebook.com/x" }).getAttribute("href")).toBe("https://adsmanager.facebook.com/x");
  });

  it("agrega una cuenta nueva: elige plataforma, pega el link y guarda (https:// se completa solo)", async () => {
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: /Añadir/ }));
    fireEvent.click(screen.getByRole("radio", { name: "Google Ads" }));
    fireEvent.change(screen.getByLabelText("Link de la cuenta"), { target: { value: "ads.google.com/aw/overview?ocid=1" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(state.save).toHaveBeenCalledWith({
      id: undefined, contactId: "c1", userId: "u1", platform: "google", url: "https://ads.google.com/aw/overview?ocid=1",
    }));
  });

  it("no guarda algo que no es un link", async () => {
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: /Añadir/ }));
    fireEvent.change(screen.getByLabelText("Link de la cuenta"), { target: { value: "hola" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("Pega el link completo de la cuenta")).toBeTruthy();
    expect(state.save).not.toHaveBeenCalled();
  });

  it("edita una existente y la quita con confirmación en dos toques", async () => {
    state.accounts = [row("a", "facebook", "https://adsmanager.facebook.com/x")];
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: "Editar Facebook Ads" }));
    fireEvent.change(screen.getByLabelText("Link de la cuenta"), { target: { value: "https://adsmanager.facebook.com/nuevo" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(state.save).toHaveBeenCalledWith(expect.objectContaining({ id: "a", platform: "facebook", url: "https://adsmanager.facebook.com/nuevo" })));

    fireEvent.click(screen.getByRole("button", { name: "Editar Facebook Ads" }));
    fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
    expect(state.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Toca otra vez/ }));
    await waitFor(() => expect(state.remove).toHaveBeenCalledWith({ id: "a", contactId: "c1" }));
  });

  it("sin permiso de edición solo se ve la lista", () => {
    state.accounts = [row("a", "facebook", "https://adsmanager.facebook.com/x")];
    renderIt(false);
    expect(screen.queryByRole("button", { name: /Añadir/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Editar/ })).toBeNull();
  });
});
