import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountProvider } from "./AccountProvider";
import { useAccount } from "./accountContext";
import { saveViewAs } from "@/lib/viewAsStaff";

let email = "e.daniel.acero.r@gmail.com";
let coAdmins: string[] = [];
const row = (id: string, name: string) => ({
  account_id: id, name, role: id === "main" ? "owner" : "agency_admin",
  is_main: id === "main", is_subaccount: id !== "main", suspended: false, staff: null,
});

vi.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: async (name: string) => ({ data: name === "co_admin_emails" ? coAdmins : [row("main", "Acros"), row("geo", "Geo")], error: null }),
    from: () => ({ select: async () => ({ data: [{ id: "s1", owner_user_id: "geo", name: "Natalia", email: "Nat@x.com" }], error: null }) }),
  },
}));
vi.mock("./useAuth", () => ({
  SUPER_ADMIN_EMAIL: "e.daniel.acero.r@gmail.com",
  signOut: vi.fn(),
  useCurrentUser: () => ({ user: { id: "u1", email } }),
}));

const Probe = () => {
  const ctx = useAccount()!;
  return <p>{[ctx.account.name, ctx.account.role, ctx.viewingAs?.name ?? "propia", ctx.accounts.length].join("|")}</p>;
};
const mount = () => render(<AccountProvider><Probe /></AccountProvider>);

describe("AccountProvider, «Login as Staff»", () => {
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); email = "e.daniel.acero.r@gmail.com"; coAdmins = []; });

  it("deja solo las cuentas del staff, con su rol y sus permisos", async () => {
    saveViewAs("u1", { email: "nat@x.com" });
    mount();
    expect(await screen.findByText("Geo|staff|Natalia|1")).toBeInTheDocument();
  });

  it("un co-admin se ve con las cuentas y el rol del superadmin", async () => {
    coAdmins = ["nat@x.com"];
    saveViewAs("u1", { email: "nat@x.com" });
    mount();
    expect(await screen.findByText("Acros|owner|Natalia|2")).toBeInTheDocument();
  });

  it("si la ficha ya no existe vuelve a la vista propia", async () => {
    saveViewAs("u1", { email: "nadie@x.com" });
    mount();
    expect(await screen.findByText("Acros|owner|propia|2")).toBeInTheDocument();
    expect(sessionStorage.length).toBe(0);
  });

  it("quien no es superadmin no puede usarlo", async () => {
    email = "otro@x.com";
    saveViewAs("u1", { email: "nat@x.com" });
    mount();
    expect(await screen.findByText("Acros|owner|propia|2")).toBeInTheDocument();
  });
});
