import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import StaffTab from "./StaffTab";

const MAIN = "main", GH = "gh";
let email = "e.daniel.acero.r@gmail.com";
let isMainAdmin = true;
let accountId = MAIN;
let rows: any[] = [];
const create = vi.fn(async (r: any) => ({ id: `new-${r.owner_user_id}`, ...r }));
const update = vi.fn(async () => ({}));
const remove = vi.fn(async () => ({}));
const access = vi.fn(async () => ({ staff_user_id: "u1" }));
let contacts: any[] = [];
let extraAccounts: any[] = [];

vi.mock("@/hooks/useCrmData", () => ({
  useStaff: () => ({ data: rows, isLoading: false }),
  useCreateStaff: () => ({ mutateAsync: create }),
  useUpdateStaff: () => ({ mutateAsync: update }),
  useDeleteStaff: () => ({ mutateAsync: remove }),
  useStaffAccess: () => ({ mutateAsync: access }),
  useStaffItemOptions: () => ({ data: [] }),
  useContacts: () => ({ data: contacts }),
}));
vi.mock("@/hooks/useAuth", () => ({
  useAccountId: () => accountId,
  useCurrentUser: () => ({ user: { email } }),
  useIsMainAdmin: () => isMainAdmin,
}));
vi.mock("@/hooks/accountContext", () => ({
  useAccount: () => ({
    account: { id: accountId, name: accountId === MAIN ? "Acros" : "GH Tree" },
    accounts: [
      { id: MAIN, name: "Acros", role: "owner", isMain: true },
      { id: GH, name: "GH Tree", role: "agency_admin", isMain: false },
      ...extraAccounts,
    ],
  }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const ana = (owner: string, extra = {}) => ({
  id: `ana-${owner}`, owner_user_id: owner, name: "Ana", email: "ana@x.com", status: "active",
  added_by_name: "Daniel Acero", added_by_agency: true,
  perm_contactos: { read: true }, perm_calendarios: { read: false }, perm_formularios: { read: false },
  ...extra,
});

describe("StaffTab", () => {
  beforeEach(() => {
    email = "e.daniel.acero.r@gmail.com"; isMainAdmin = true; accountId = MAIN; rows = [];
    create.mockClear(); update.mockClear(); remove.mockClear(); access.mockClear(); contacts = []; extraAccounts = [];
  });

  it("agrupa las fichas de una persona y dice a qué accede y quién la agregó", () => {
    rows = [ana(MAIN), ana(GH)];
    render(<StaffTab />);
    expect(screen.getByText("1 miembro")).toBeInTheDocument();
    expect(screen.getByText("Accede a: Acros, GH Tree")).toBeInTheDocument();
    expect(screen.getByText("Agregado por Daniel Acero")).toBeInTheDocument();
  });

  it("al editar, marcar otra cuenta crea su ficha y desmarcar una la quita", async () => {
    rows = [ana(MAIN)];
    render(<StaffTab />);
    fireEvent.click(screen.getByTitle("Editar"));
    const [main, gh] = screen.getAllByRole("checkbox");
    fireEvent.click(gh);
    fireEvent.click(main);
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(access).toHaveBeenCalledWith({ staffId: "new-gh", password: undefined }));
    expect(create.mock.calls[0][0]).toMatchObject({ owner_user_id: GH, email: "ana@x.com" });
    expect(remove).toHaveBeenCalledWith({ id: "ana-main", name: "Ana" });
    expect(update).not.toHaveBeenCalled();
  });

  it("no deja guardar sin ninguna cuenta marcada", () => {
    rows = [ana(MAIN)];
    render(<StaffTab />);
    fireEvent.click(screen.getByTitle("Editar"));
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
  });

  it("el cliente ve al staff de la agencia pero no puede tocarlo", () => {
    email = "cliente@x.com"; isMainAdmin = false; accountId = GH;
    rows = [ana(GH)];
    render(<StaffTab />);
    expect(screen.getByText("Agregado por Daniel Acero")).toBeInTheDocument();
    expect(screen.queryByTitle("Editar")).not.toBeInTheDocument();
    expect(screen.queryByTitle("Eliminar")).not.toBeInTheDocument();
    expect(screen.queryByText(/Accede a:/)).not.toBeInTheDocument();
  });

  it("al editar, una contraseña nueva se aplica a su ficha", async () => {
    rows = [ana(MAIN, { staff_user_id: "u1" })];
    render(<StaffTab />);
    fireEvent.click(screen.getByTitle("Editar"));
    expect(screen.getByText("Usuario para entrar")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Sin cambios"), { target: { value: "corta" } });
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText("Sin cambios"), { target: { value: "nueva-clave-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(access).toHaveBeenCalledWith({ staffId: "ana-main", password: "nueva-clave-1" }));
  });

  it("muestra el teléfono como usuario del staff sin correo", () => {
    rows = [ana(MAIN, { name: "Natalia", email: "34653056234@staff.acrosoftlabs.com", phone: "+34 653056234" })];
    render(<StaffTab />);
    expect(screen.getByText("+34 653056234")).toBeInTheDocument();
    expect(screen.queryByText(/staff\.acrosoftlabs\.com/)).not.toBeInTheDocument();
  });

  it("genera una contraseña visible y válida", () => {
    rows = [ana(MAIN, { staff_user_id: "u1" })];
    render(<StaffTab />);
    fireEvent.click(screen.getByTitle("Editar"));
    fireEvent.click(screen.getByRole("button", { name: /Generar/ }));
    const input = screen.getByPlaceholderText("Sin cambios") as HTMLInputElement;
    expect(input.type).toBe("text");
    expect(input.value).toMatch(/^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
    expect(screen.getByRole("button", { name: "Guardar cambios" })).not.toBeDisabled();
  });

  it("«Ver Todos» y «Administrar Todos» de calendarios y formularios quedan guardados", async () => {
    rows = [ana(MAIN)];
    render(<StaffTab />);
    fireEvent.click(screen.getByTitle("Editar"));
    const [verCalendarios, verFormularios] = screen.getAllByRole("button", { name: "Ver Todos" });
    fireEvent.click(verCalendarios);
    fireEvent.click(screen.getAllByRole("button", { name: "Administrar Todos" })[1]);
    expect(verFormularios).toHaveClass("bg-primary");
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect((update.mock.calls[0] as any[])[0]).toMatchObject({
      id: "ana-main",
      perm_calendarios: { read: true, edit: false, create: false, delete: false },
      perm_calendarios_items: null,
      perm_formularios: { read: true, edit: true, create: true, delete: true },
      perm_formularios_items: null,
    });
  });

  it("«Todas las subcuentas» marca y desmarca las subcuentas sin tocar la principal", () => {
    extraAccounts = [{ id: "elyer", name: "Elyer", role: "agency_admin", isMain: false }];
    rows = [ana(MAIN)];
    render(<StaffTab />);
    fireEvent.click(screen.getByTitle("Editar"));
    const all = screen.getByRole("checkbox", { name: "Todas las subcuentas" });
    const box = (name: string) => screen.getByRole("checkbox", { name });
    fireEvent.click(all);
    expect(box("GH Tree")).toBeChecked();
    expect(box("Elyer")).toBeChecked();
    fireEvent.click(all);
    expect(box("GH Tree")).not.toBeChecked();
    expect(box("Acros")).toBeChecked();
  });

  it("Ventas, Rentabilidad y Expandlogy se muestran solo en la cuenta principal y se guardan", async () => {
    rows = [ana(MAIN), ana(GH)];
    render(<StaffTab />);
    fireEvent.click(screen.getByTitle("Editar"));
    const toggles = screen.getAllByRole("button", { name: "Mostrar" }).filter((b) => b.textContent === "Mostrar");
    expect(toggles).toHaveLength(3);
    fireEvent.click(toggles[1]);
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
    expect((update.mock.calls[0] as any[])[0]).toMatchObject({
      id: "ana-main", perm_ventas: { read: false }, perm_rentabilidad: { read: true }, perm_expandlogy: { read: false },
    });
  });
});
