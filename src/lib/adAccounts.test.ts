import { describe, expect, it } from "vitest";
import { adPlatformLabel, normalizeAdUrl, shortAdUrl } from "./adAccounts";

describe("cuentas publicitarias: links", () => {
  it("deja el link listo: sin espacios y con https:// si lo pegaron sin él", () => {
    expect(normalizeAdUrl("  https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=123  ")).toBe("https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=123");
    expect(normalizeAdUrl("ads.google.com/aw/overview?ocid=99")).toBe("https://ads.google.com/aw/overview?ocid=99");
    expect(normalizeAdUrl("http://ads.google.com")).toBe("http://ads.google.com/");
  });
  it("rechaza lo que no es un link", () => {
    for (const bad of ["", "   ", "hola", "facebook", "javascript:alert(1)", "ftp://a.com/x", "https://a b.com", "mailto:a@b.com"]) {
      expect(normalizeAdUrl(bad), bad).toBeNull();
    }
  });
  it("muestra el link corto y el nombre de la plataforma", () => {
    expect(shortAdUrl("https://www.ads.google.com/aw/overview/")).toBe("ads.google.com/aw/overview");
    expect(adPlatformLabel("facebook")).toBe("Facebook Ads");
    expect(adPlatformLabel("google")).toBe("Google Ads");
  });
});
