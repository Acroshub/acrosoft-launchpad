import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import CrmContacts from "./CrmContacts";

const H = vi.hoisted(() => ({ contacts: ["a", "b", "c"].map((id) => ({ id, user_id: "u1", name: `Cliente ${id}`, email: null, phone: null, company: null, tags: [], notes: null, custom_fields: {}, created_at: "2026-12-01" })) }));

vi.mock("@/hooks/useCrmData", async (orig) => {
  const real = await orig<typeof import("@/hooks/useCrmData")>();
  const q = (data: unknown) => () => ({ data, isLoading: false, isError: false });
  const m = () => ({ mutateAsync: vi.fn(), mutate: vi.fn(), isPending: false });
  return {
    ...real,
    useContacts: q(H.contacts), useForms: q([]), useClientAccounts: q(H.contacts.map((c) => ({ id: "acc" + c.id, contact_id: c.id, status: "active", deleted_at: null }))),
    useSales: q([]), useServices: q([]), useContactNotes: q([]), useSaasAccess: q(null),
    useCreateContact: m, useUpdateContact: m, useDeleteContact: m, useCreateContactNote: m, useUpdateContactNote: m, useDeleteContactNote: m,
    useCreateSaasClient: m, useDisableSaasClient: m, useEnableSaasClient: m,
    useContactAdAccounts: (id: string) => ({ data: [{ id: "r" + id, contact_id: id, user_id: "u1", platform: "google", url: "https://ads.google.com/" + id, created_at: "x" }], isLoading: false }),
    useSaveContactAdAccount: m, useDeleteContactAdAccount: m,
    usePushReminders: q([]),
  };
});
vi.mock("@/hooks/useAuth", () => ({
  useStaffPermissions: () => ({ can: () => true, ownerUserId: "u1" }),
  useAccountId: () => "u1",
  useCurrentUser: () => ({ user: { id: "u1" } }),
}));
vi.mock("@/lib/supabase", () => ({ supabase: { from: () => { const b: any = new Proxy(() => b, { get: (_t, p) => p === "then" ? (r: any) => r({ data: [], error: null }) : () => b }); return b; }, functions: { invoke: vi.fn() }, auth: {} } }));

afterEach(cleanup);

describe("ficha del contacto: cuentas publicitarias", () => {
  it("al cambiar de contacto queda una sola sección por panel, con las cuentas del contacto elegido", () => {
    render(<QueryClientProvider client={new QueryClient()}><CrmContacts isSuperAdmin /></QueryClientProvider>);
    // Antes cada cambio dejaba una sección más: ContactAdAccounts y PushReminders compartían la misma key en la lista.
    for (const [name, id] of [["Cliente a", "a"], ["Cliente b", "b"], ["Cliente c", "c"], ["Cliente a", "a"]]) {
      fireEvent.click(screen.getAllByText(name)[0]);
      // Dos paneles en el DOM (móvil y escritorio), uno visible según el ancho: una sección en cada uno.
      expect(screen.queryAllByText("Cuentas publicitarias")).toHaveLength(2);
      const links = [...document.querySelectorAll("a[href^='https://ads.google.com']")].map((a) => a.getAttribute("href"));
      expect(links).toEqual([`https://ads.google.com/${id}`, `https://ads.google.com/${id}`]);
    }
  });
});
