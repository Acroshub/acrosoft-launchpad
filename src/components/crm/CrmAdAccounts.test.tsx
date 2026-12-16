import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import CrmAdAccounts from "./CrmAdAccounts";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

let bms: any[] = [];
let accounts: any[] = [];
const addBm = vi.fn(async (_: any) => {});
const addAccounts = vi.fn(async (_: any) => {});
const updateAccount = vi.fn();
const updateAccountAsync = vi.fn(async (_: any) => {});

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/hooks/useBusinessManagers", () => ({
  isDuplicate: () => false,
  useBusinessManagers: () => ({ data: bms, isLoading: false }),
  useBmAdAccounts: () => ({ data: accounts, isLoading: false }),
  useBusinessManagerMutations: () => ({
    addBm: { mutateAsync: addBm, isPending: false },
    updateBm: { mutateAsync: vi.fn(), isPending: false },
    removeBm: { mutateAsync: vi.fn() },
    addAccounts: { mutateAsync: addAccounts, isPending: false },
    updateAccount: { mutate: updateAccount, mutateAsync: updateAccountAsync, isPending: false },
    removeAccount: { mutateAsync: vi.fn() },
  }),
}));

const bm = (p = {}) => ({ id: "r1", bm_id: "100000001", name: "BM Uno", url: "https://business.facebook.com/?business_id=100000001", ...p });
const acc = (p = {}) => ({ id: "a1", business_manager_id: "r1", account_id: "200000001", name: "", url: "https://x.com/?act=200000001", in_use: false, ...p });

beforeEach(() => { bms = []; accounts = []; [addBm, addAccounts, updateAccount, updateAccountAsync].forEach((f) => f.mockClear()); });

describe("CrmAdAccounts", () => {
  it("muestra cuántas Ad Accounts quedan libres en cada BM y los totales", () => {
    bms = [bm()];
    accounts = [acc({ name: "Cliente A" }), acc({ id: "a2", account_id: "200000002", in_use: true })];
    render(<CrmAdAccounts />);
    expect(screen.getByText(/1 libre/)).toBeTruthy();
    expect(screen.getByText("Cliente A")).toBeTruthy();
  });

  it("una BM con todo en uso se sigue mostrando y lo dice", () => {
    bms = [bm()];
    accounts = [acc({ in_use: true })];
    render(<CrmAdAccounts />);
    expect(screen.getByText("BM Uno")).toBeTruthy();
    expect(screen.getAllByText("Todo en uso").length).toBeGreaterThan(0);
  });

  it("marcar una Ad Account en uso la guarda", () => {
    bms = [bm()];
    accounts = [acc()];
    render(<CrmAdAccounts />);
    fireEvent.click(screen.getByRole("switch"));
    expect(updateAccount).toHaveBeenCalledWith({ id: "a1", in_use: true }, expect.anything());
  });

  it("filtra por BM con libres y por búsqueda", () => {
    bms = [bm(), bm({ id: "r2", bm_id: "100000002", name: "BM Dos" })];
    accounts = [acc(), acc({ id: "a2", business_manager_id: "r2", account_id: "200000002", name: "Tienda", in_use: true })];
    render(<CrmAdAccounts />);
    fireEvent.click(screen.getByRole("radio", { name: /Con libres/ }));
    expect(screen.queryByText("BM Dos")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /Todas/ }));
    fireEvent.change(screen.getByLabelText("Buscar"), { target: { value: "tienda" } });
    expect(screen.queryByText("BM Uno")).toBeNull();
    expect(screen.getByText("BM Dos")).toBeTruthy();
  });

  it("filtra las BM que no tienen Ad Accounts", () => {
    bms = [bm(), bm({ id: "r2", bm_id: "100000002", name: "BM Vacía" })];
    accounts = [acc()];
    render(<CrmAdAccounts />);
    fireEvent.click(screen.getByRole("radio", { name: /Sin Ad Accounts/ }));
    expect(screen.queryByText("BM Uno")).toBeNull();
    expect(screen.getByText("BM Vacía")).toBeTruthy();
  });

  it("crea una BM con el ID del link y cada Ad Account con su nombre", async () => {
    render(<CrmAdAccounts />);
    fireEvent.click(screen.getByText("Agregar tu primera BM"));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Link de la BM"), { target: { value: "https://business.facebook.com/latest/home?business_id=123456789" } });
    fireEvent.change(within(dialog).getByLabelText("Nombre de la BM"), { target: { value: "Mi BM" } });
    fireEvent.change(within(dialog).getByLabelText("Nombre de la Ad Account 1"), { target: { value: "Cliente A" } });
    fireEvent.change(within(dialog).getByLabelText("Link de la Ad Account 1"), { target: { value: "https://adsmanager.facebook.com/x?act=111111" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /Otra Ad Account/ }));
    fireEvent.change(within(dialog).getByLabelText("Link de la Ad Account 2"), { target: { value: "https://adsmanager.facebook.com/x?act=222222" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(addBm).toHaveBeenCalled());
    const arg = addBm.mock.calls[0][0];
    expect(arg.bm).toMatchObject({ bm_id: "123456789", name: "Mi BM" });
    expect(arg.accounts).toMatchObject([
      { account_id: "111111", name: "Cliente A" },
      { account_id: "222222", name: "" },
    ]);
  });

  it("al añadir Ad Accounts a una BM avisa de las que ya están guardadas", async () => {
    bms = [bm()];
    accounts = [acc()];
    render(<CrmAdAccounts />);
    fireEvent.click(screen.getByRole("button", { name: "Añadir Ad Account a BM Uno" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Link de la Ad Account 1"), { target: { value: "https://x.com/?act=200000001" } });
    expect(within(dialog).getByText(/ya está guardada/)).toBeTruthy();
    expect((within(dialog).getByRole("button", { name: "Guardar" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("Nombre de la Ad Account 1"), { target: { value: "Nueva" } });
    fireEvent.change(within(dialog).getByLabelText("Link de la Ad Account 1"), { target: { value: "https://x.com/?act=300000003" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(addAccounts).toHaveBeenCalledWith({ bmRowId: "r1", accounts: [{ account_id: "300000003", url: "https://x.com/?act=300000003", name: "Nueva" }] }));
  });

  it("al editar una Ad Account se puede ponerle nombre y cambiarla de BM", async () => {
    bms = [bm(), bm({ id: "r2", bm_id: "100000002", name: "BM Dos" })];
    accounts = [acc()];
    render(<CrmAdAccounts />);
    fireEvent.click(screen.getByLabelText(/Editar Ad Account …0001/));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Nombre"), { target: { value: "Cliente A" } });
    fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: "r2" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(updateAccountAsync).toHaveBeenCalledWith(expect.objectContaining({ id: "a1", name: "Cliente A", business_manager_id: "r2" })));
  });

  it("no deja guardar si el link de la BM no trae ID", async () => {
    render(<CrmAdAccounts />);
    fireEvent.click(screen.getByText("Agregar tu primera BM"));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Link de la BM"), { target: { value: "https://business.facebook.com/latest/home" } });
    fireEvent.change(within(dialog).getByLabelText("Nombre de la BM"), { target: { value: "X" } });
    expect((within(dialog).getByRole("button", { name: "Guardar" }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(dialog).getByText(/No encuentro el ID de la BM/)).toBeTruthy();
  });
});
