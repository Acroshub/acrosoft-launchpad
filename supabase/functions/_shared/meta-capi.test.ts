import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { buildCapiPayload, buildUserData, parseTracking, sendCapiEvent, sha256Hex } from "./meta-capi.ts";
import { normalizeMatchData, parseLocation } from "./meta-match.ts";

const EID = "3f2b8c1e-5d4a-4e7b-9a10-1c2d3e4f5a6b";

Deno.test("normaliza nombre, teléfono y ubicación como pide Meta", () => {
  assertEquals(
    normalizeMatchData({ name: "Carlos  Ramírez", whatsapp: "+1 713 555 0101", location: "Houston, TX 77002" }),
    { fn: "carlos", ln: "ramírez", ph: "17135550101", country: "us", ct: "houston", st: "tx", zp: "77002" },
  );
  assertEquals(normalizeMatchData({ name: "Ana", whatsapp: "+591 57697071", location: "" }), { fn: "ana", ph: "59157697071" });
  // Teléfono demasiado corto: se omite.
  assertEquals(normalizeMatchData({ name: "Ana", whatsapp: "123", location: "" }).ph, undefined);
});

Deno.test("parseLocation: formatos habituales y lo que no reconoce se omite", () => {
  assertEquals(parseLocation("Houston, TX 77002"), { zp: "77002", ct: "houston", st: "tx" });
  assertEquals(parseLocation("Houston TX 77002-1234"), { zp: "77002", ct: "houston", st: "tx" });
  assertEquals(parseLocation("San Antonio, TX"), { ct: "sanantonio", st: "tx" });
  assertEquals(parseLocation("Austin, Texas 78701"), { zp: "78701", ct: "austin" });
  assertEquals(parseLocation("77002"), { zp: "77002" });
  assertEquals(parseLocation("Houston"), { ct: "houston" });
});

Deno.test("user_data: hashea lo personal y deja IP, UA, fbp y fbc en claro", async () => {
  const u = await buildUserData({
    name: "Carlos Ramírez", whatsapp: "+1 713 555 0101", location: "Houston, TX 77002", email: "",
    ip: "203.0.113.5", userAgent: "UA/1", fbp: "fb.1.1700000000000.1", fbc: "",
  });
  assertEquals(u.ph, [await sha256Hex("17135550101")]);
  assertEquals(u.fn, [await sha256Hex("carlos")]);
  assertEquals(u.country, [await sha256Hex("us")]);
  assertEquals(u.client_ip_address, "203.0.113.5");
  assertEquals(u.client_user_agent, "UA/1");
  assertEquals(u.fbp, "fb.1.1700000000000.1");
  assert(!("fbc" in u) && !("em" in u));
  // Nada de datos personales en claro.
  assert(!JSON.stringify(u).includes("carlos") && !JSON.stringify(u).includes("17135550101"));
});

Deno.test("sha256 conocido", async () => {
  assertEquals(await sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

Deno.test("parseTracking: exige un event_id válido y filtra lo demás", () => {
  assertEquals(parseTracking({}), null);
  assertEquals(parseTracking({ tracking: { event_id: "x" } }), null);
  assertEquals(
    parseTracking({ tracking: { event_id: EID.toUpperCase(), fbp: "fb.1.1700000000000.12345", fbc: "mal formato", url: "https://www.acrossoftware.com/marketing-tree?fbclid=abc#x" } }),
    { eventId: EID, fbp: "fb.1.1700000000000.12345", fbc: "", sourceUrl: "https://www.acrossoftware.com/marketing-tree" },
  );
  assertEquals(parseTracking({ tracking: { event_id: EID, url: "javascript:alert(1)" } })?.sourceUrl, "");
});

Deno.test("payload del evento", () => {
  const p = buildCapiPayload({
    pixelId: "1", accessToken: "t", eventName: "Lead", eventId: EID, sourceUrl: "https://x.test/p", userData: { a: 1 }, customData: { b: 2 }, eventTime: 1700000000,
  });
  assertEquals(p, { data: [{ event_name: "Lead", event_time: 1700000000, event_id: EID, action_source: "website", event_source_url: "https://x.test/p", user_data: { a: 1 }, custom_data: { b: 2 } }] });
});

Deno.test("sendCapiEvent: manda el token en el cuerpo (no en la URL) y nunca lanza", async () => {
  let seen: { url: string; body: Record<string, unknown> } | null = null;
  const ok = await sendCapiEvent({
    pixelId: "999", accessToken: "SECRET", eventName: "Lead", eventId: EID, sourceUrl: "", userData: {},
    fetchImpl: ((url: string, init: RequestInit) => { seen = { url, body: JSON.parse(String(init.body)) }; return Promise.resolve(new Response("{}", { status: 200 })); }) as unknown as typeof fetch,
  });
  assertEquals(ok, true);
  assert(seen!.url.endsWith("/999/events") && !seen!.url.includes("SECRET"));
  assertEquals(seen!.body.access_token, "SECRET");

  assertEquals(await sendCapiEvent({ pixelId: "1", accessToken: "t", eventName: "Lead", eventId: EID, sourceUrl: "", userData: {}, fetchImpl: (() => Promise.reject(new Error("red"))) as unknown as typeof fetch }), false);
  assertEquals(await sendCapiEvent({ pixelId: "1", accessToken: "t", eventName: "Lead", eventId: EID, sourceUrl: "", userData: {}, fetchImpl: (() => Promise.resolve(new Response('{"error":{"code":190}}', { status: 400 }))) as unknown as typeof fetch }), false);
});
