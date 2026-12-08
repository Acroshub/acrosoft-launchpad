import { describe, it, expect, vi, afterEach } from "vitest";
import { accountFetch, setActiveAccountId } from "./activeAccount";

const sentHeader = async (url: string) => {
  const spy = vi.fn(async () => new Response("ok"));
  vi.stubGlobal("fetch", spy);
  await accountFetch(url, { headers: { apikey: "k" } });
  const init = (spy.mock.calls[0] as unknown as [string, RequestInit])[1];
  const headers = new Headers(init.headers);
  expect(headers.get("apikey")).toBe("k");
  return headers.get("x-account-id");
};

describe("accountFetch", () => {
  afterEach(() => { setActiveAccountId(null); vi.unstubAllGlobals(); });

  it("manda la cuenta elegida en las consultas de datos", async () => {
    setActiveAccountId("cuenta-1");
    expect(await sentHeader("https://x.supabase.co/rest/v1/crm_contacts")).toBe("cuenta-1");
  });

  it("no la manda a las Edge Functions ni a Auth", async () => {
    setActiveAccountId("cuenta-1");
    expect(await sentHeader("https://x.supabase.co/functions/v1/sync-to-google")).toBeNull();
    expect(await sentHeader("https://x.supabase.co/auth/v1/user")).toBeNull();
  });

  it("sin cuenta elegida no agrega nada", async () => {
    expect(await sentHeader("https://x.supabase.co/rest/v1/crm_contacts")).toBeNull();
  });
});
