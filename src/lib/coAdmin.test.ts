import { describe, expect, it, vi } from "vitest";
import { knownCrmUser, resolveCrmUser } from "./coAdmin";

const rpc = vi.fn();
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

const user = (id: string) => ({ id, email: `${id}@staff.x`, user_metadata: { account_type: "staff" } }) as any;

describe("co-admin", () => {
  it("se presenta como el superadmin y recuerda quién es", async () => {
    rpc.mockResolvedValueOnce({ data: { id: "admin", email: "daniel@x.com" }, error: null });
    const result = await resolveCrmUser(user("cami"));
    expect(result).toMatchObject({ id: "admin", email: "daniel@x.com", coAdmin: { id: "cami" } });
    expect(result.user_metadata.account_type).toBeUndefined();
    expect(knownCrmUser(user("cami"))?.id).toBe("admin");
  });

  it("los demás siguen siendo ellos, y un fallo no se recuerda", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: new Error("red") });
    expect((await resolveCrmUser(user("otro"))).id).toBe("otro");
    expect(knownCrmUser(user("otro"))).toBeUndefined();
    rpc.mockResolvedValueOnce({ data: null, error: null });
    expect((await resolveCrmUser(user("otro"))).id).toBe("otro");
    expect(knownCrmUser(user("otro"))?.id).toBe("otro");
  });
});
