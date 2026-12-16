import { describe, expect, it } from "vitest";
import { adAccountLabel, bmAvailability, checkDrafts, newDraft, parseAdAccountLink, parseBmLink } from "./businessManagers";

describe("parseBmLink", () => {
  it("saca el ID de business_id", () => {
    expect(parseBmLink("https://business.facebook.com/latest/home?business_id=123456789012")?.id).toBe("123456789012");
    expect(parseBmLink("business.facebook.com/settings/ad-accounts/555555?business_id=987654321")?.id).toBe("987654321");
  });
  it("rechaza lo que no trae el ID", () => {
    expect(parseBmLink("https://business.facebook.com/latest/home")).toBeNull();
    expect(parseBmLink("hola")).toBeNull();
  });
});

describe("parseAdAccountLink", () => {
  it("lee act= del Administrador de anuncios, con o sin act_", () => {
    expect(parseAdAccountLink("https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=111222333&business_id=999888777")?.id).toBe("111222333");
    expect(parseAdAccountLink("https://adsmanager.facebook.com/x?act=act_111222333")?.id).toBe("111222333");
  });
  it("lee el ID de la configuración de la BM", () => {
    expect(parseAdAccountLink("https://business.facebook.com/settings/ad-accounts/444555666?business_id=999888777")?.id).toBe("444555666");
  });
  it("no toma asset_id (puede ser una Página) ni el business_id", () => {
    expect(parseAdAccountLink("https://business.facebook.com/latest/home?asset_id=777666555&business_id=999888777")).toBeNull();
  });
});

describe("bmAvailability", () => {
  it("distingue sin cuentas, todo en uso y con libres", () => {
    expect(bmAvailability([]).kind).toBe("empty");
    expect(bmAvailability([{ in_use: true }, { in_use: true }])).toEqual({ kind: "full", total: 2 });
    expect(bmAvailability([{ in_use: true }, { in_use: false }])).toEqual({ kind: "free", free: 1, total: 2 });
  });
});

describe("adAccountLabel", () => {
  it("usa el nombre o, sin él, los últimos dígitos del ID", () => {
    expect(adAccountLabel({ name: "Cliente A", account_id: "123456" })).toBe("Cliente A");
    expect(adAccountLabel({ name: " ", account_id: "123456" })).toBe("Ad Account …3456");
  });
});

describe("checkDrafts", () => {
  it("ignora filas vacías, reconoce IDs y marca repetidas, ya guardadas y sin ID", () => {
    const rows = [
      { ...newDraft("https://x.com/a?act=11111"), name: " Cliente A " },
      newDraft(""),
      newDraft("https://x.com/a?act=11111"),
      newDraft("https://x.com/a?act=22222"),
      newDraft("https://x.com/sin-id"),
    ];
    const r = checkDrafts(rows, new Set(["22222"]));
    expect(r[0]).toMatchObject({ kind: "ok", id: "11111", name: "Cliente A" });
    expect(r[1].kind).toBe("empty");
    expect(r[2]).toMatchObject({ kind: "error", message: "Está repetida en la lista" });
    expect(r[3]).toMatchObject({ kind: "error", message: "Esta Ad Account ya está guardada" });
    expect(r[4].kind).toBe("error");
  });
});
