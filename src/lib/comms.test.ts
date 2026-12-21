import { describe, expect, it } from "vitest";
import type { CrmWaMessage } from "@/lib/supabase";
import { accountBadges, commPhoneKey, commPreview, groupPeople, mergeTimeline, personEmail, personName, smsBlockReason, type CommMessage, type CommPerson } from "./comms";

const person = (p: Partial<CommPerson>): CommPerson => ({
  key: "14154249613", kind: "contact", account_id: "a1", account_name: "Geo tree service", is_main: false,
  contact_id: "c1", name: null, email: null, phone: null, ...p,
});

describe("commPhoneKey", () => {
  it("normaliza igual que comm_phone_key en SQL", () => {
    expect(commPhoneKey("(415) 424-9613")).toBe("14154249613");
    expect(commPhoneKey("+1 415 424 9613")).toBe("14154249613");
    expect(commPhoneKey("+34 653 05 62 34")).toBe("34653056234");
    expect(commPhoneKey("12345")).toBeNull();
    expect(commPhoneKey("")).toBeNull();
    expect(commPhoneKey(null)).toBeNull();
  });
  it("un BSUID de WhatsApp no es un teléfono", () => {
    expect(commPhoneKey("PE.890226963914597")).toBeNull();
  });
});

describe("accountBadges", () => {
  it("una insignia por cuenta; si además es dueño, se ve como dueño y va primero", () => {
    const badges = accountBadges([
      person({ account_id: "main", account_name: "Acros Software LLC", is_main: true }),
      person({ account_id: "geo", account_name: "Geo tree service" }),
      person({ account_id: "geo", account_name: "Geo tree service", kind: "owner", contact_id: null }),
      person({ account_id: "gh", account_name: "GH tree services" }),
    ]);
    expect(badges.map((b) => b.label)).toEqual(["Dueño · Geo tree service", "Acros Software LLC", "GH tree services"]);
  });
  it("sin fichas no hay insignias", () => {
    expect(accountBadges([])).toEqual([]);
  });
});

describe("personName / personEmail / groupPeople", () => {
  it("prefiere el nombre del dueño y toma el primer correo", () => {
    const people = [person({ name: "TEST NATALIA" }), person({ kind: "owner", name: "Natalia", email: "NATI@X.COM" })];
    expect(personName(people)).toBe("Natalia");
    expect(personEmail(people)).toBe("nati@x.com");
    expect(personEmail([], "otro@x.com")).toBe("otro@x.com");
  });
  it("agrupa por clave", () => {
    const map = groupPeople([person({ key: "1" }), person({ key: "2" }), person({ key: "1", account_id: "b" })]);
    expect(map.get("1")).toHaveLength(2);
    expect(map.get("2")).toHaveLength(1);
  });
});

describe("mergeTimeline", () => {
  const wa = (id: string, at: string) => ({ id, created_at: at }) as CrmWaMessage;
  const comm = (id: string, at: string) => ({ id, created_at: at }) as CommMessage;
  it("intercala WhatsApp y SMS/correos por fecha", () => {
    const out = mergeTimeline(
      [wa("w1", "2026-12-10T10:00:00Z"), wa("w2", "2026-12-10T12:00:00Z")],
      [comm("s1", "2026-12-10T11:00:00Z"), comm("s0", "2026-12-09T09:00:00Z")],
    );
    expect(out.map((i) => `${i.kind}:${i.msg.id}`)).toEqual(["comm:s0", "wa:w1", "comm:s1", "wa:w2"]);
  });
});

describe("commPreview", () => {
  it("dice el canal y, en correos, el asunto", () => {
    expect(commPreview({ last_channel: "sms", last_direction: "in", last_subject: null, last_body: "STOP" })).toBe("SMS recibido: STOP");
    expect(commPreview({ last_channel: "email", last_direction: "out", last_subject: "Tu estimado", last_body: "Hola" })).toBe("Correo: Tu estimado");
    expect(commPreview({ last_channel: "whatsapp", last_direction: "out", last_subject: null, last_body: "Hola\n\nqué tal" })).toBe("WhatsApp: Hola qué tal");
  });
});

describe("smsBlockReason", () => {
  it("se puede escribir a un número +1 que no se dio de baja", () => {
    expect(smsBlockReason("14154249613")).toBeNull();
    expect(smsBlockReason("14154249613", null)).toBeNull();
  });
  it("sin teléfono (hilo de correo o sin clave) no hay SMS", () => {
    expect(smsBlockReason(null)).toMatch(/no tiene teléfono/);
    expect(smsBlockReason("email:ana@example.com")).toMatch(/no tiene teléfono/);
  });
  it("el toll-free solo entrega a EE. UU. y Canadá", () => {
    expect(smsBlockReason("59168484191")).toMatch(/EE\. UU\./);
    expect(smsBlockReason("34653056234")).toMatch(/EE\. UU\./);
  });
  it("quien respondió STOP queda bloqueado", () => {
    expect(smsBlockReason("14154249613", "2026-12-12T10:00:00Z")).toMatch(/STOP/);
  });
});
