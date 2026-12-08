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
const invite = vi.fn(async () => ({}));

vi.mock("@/hooks/useCrmData", () => ({
  useStaff: () => ({ data: rows, isLoading: false }),
  useCreateStaff: () => ({ mutateAsync: create }),
  useUpdateStaff: () => ({ mutateAsync: update }),
  useDeleteStaff: () => ({ mutateAsync: remove }),
  useInviteStaff: () => ({ mutateAsync: invite }),
  useStaffItemOptions: () => ({ data: [] }),
  useContacts: () => ({ data: [] }),
}));
vi.mock("@/hooks/useAuth", () => ({
  useAccountId: () => accountId,
  useCurrentUser: () => ({ user: { email } }),
  useIsMainAdmin: () => isMainAdmin,
}));
vi.mock("@/hooks/accountContext", () => ({
  useAccount: () => ({
    account: { id: accountId, name: accountId === MAIN ? "Acros" : "GH Tree" },
    accounts: [{ id: MAIN, name: "Acros", role: "owner" }, { id: GH, name: "GH Tree", role: "agency_admin" }],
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
    create.mockClear(); update.mockClear(); remove.mockClear(); invite.mockClear();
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
    await waitFor(() => expect(invite).toHaveBeenCalledWith({ staffId: "new-gh" }));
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
});
