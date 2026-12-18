import { describe, expect, it } from "vitest";
import {
  countByFilter, daysRunning, durationLabel, hostOf, initials, libraryUrl, normalizeTag, relativeTime, selectAds, tagCounts,
  type AdLike,
} from "./visualAds";

const NOW = new Date(2026, 11, 18, 15, 30); // 18 dic 2026, a media tarde

const ad = (p: Partial<AdLike> = {}): AdLike => ({
  ad_library_id: "1001", page_name: "Gray Brothers Tree Service", body: "Free estimate today", headline: "Tree removal",
  tags: [], is_favorite: false, is_active: true, started_at: "2026-11-18", ended_at: null,
  created_at: "2026-12-10T10:00:00Z", ...p,
});

describe("libraryUrl", () => {
  it("arma el link público de la Biblioteca con el ID", () => {
    expect(libraryUrl("1869870947369576")).toBe("https://www.facebook.com/ads/library/?id=1869870947369576");
  });
  it("nunca deja pasar caracteres raros en el ID", () => {
    expect(libraryUrl("1&x=2")).toBe("https://www.facebook.com/ads/library/?id=1%26x%3D2");
  });
});

describe("daysRunning / durationLabel", () => {
  it("cuenta los días desde el inicio hasta hoy si sigue activo", () => {
    expect(daysRunning(ad({ started_at: "2026-11-18" }), NOW)).toBe(30);
    expect(durationLabel(ad({ started_at: "2026-11-18" }), NOW)).toBe("Activo · 30 días");
  });
  it("un anuncio terminado cuenta hasta su fecha de fin, no hasta hoy", () => {
    const ended = ad({ is_active: false, started_at: "2026-11-01", ended_at: "2026-11-10" });
    expect(daysRunning(ended, NOW)).toBe(9);
    expect(durationLabel(ended, NOW)).toBe("Terminado · 9 días");
  });
  it("terminado sin fecha de fin cuenta hasta hoy", () => {
    expect(daysRunning(ad({ is_active: false, started_at: "2026-12-08", ended_at: null }), NOW)).toBe(10);
  });
  it("usa singular y «hoy»", () => {
    expect(durationLabel(ad({ started_at: "2026-12-17" }), NOW)).toBe("Activo · 1 día");
    expect(durationLabel(ad({ started_at: "2026-12-18" }), NOW)).toBe("Activo · hoy");
  });
  it("sin fecha de inicio solo dice el estado", () => {
    expect(daysRunning(ad({ started_at: null }), NOW)).toBeNull();
    expect(durationLabel(ad({ started_at: null }), NOW)).toBe("Activo");
    expect(durationLabel(ad({ started_at: null, is_active: false }), NOW)).toBe("Terminado");
  });
  it("una fecha futura (reloj desfasado) no da días negativos", () => {
    expect(daysRunning(ad({ started_at: "2027-01-05" }), NOW)).toBe(0);
  });
  it("no depende de la hora del día ni del cambio de horario", () => {
    const earlyMorning = new Date(2026, 2, 9, 0, 5); // día siguiente al cambio de hora en EE. UU.
    expect(daysRunning(ad({ started_at: "2026-03-08" }), earlyMorning)).toBe(1);
  });
});

describe("normalizeTag / tagCounts", () => {
  it("normaliza como la Edge Function", () => {
    expect(normalizeTag("  Tree   Service ")).toBe("tree service");
    expect(normalizeTag("x".repeat(60))).toHaveLength(40);
  });
  it("cuenta las etiquetas, las más usadas primero y en orden alfabético al empatar", () => {
    const ads = [ad({ tags: ["video", "gancho"] }), ad({ tags: ["video"] }), ad({ tags: ["antes-despues"] })];
    expect(tagCounts(ads)).toEqual([
      { tag: "video", count: 2 }, { tag: "antes-despues", count: 1 }, { tag: "gancho", count: 1 },
    ]);
  });
});

describe("selectAds", () => {
  const ads = [
    ad({ ad_library_id: "1", page_name: "Alpha Trees", created_at: "2026-12-01T00:00:00Z", started_at: "2026-12-10", tags: ["video"] }),
    ad({ ad_library_id: "2", page_name: "Beta HVAC", created_at: "2026-12-03T00:00:00Z", started_at: "2026-06-01", is_favorite: true, body: "AC repair now" }),
    ad({ ad_library_id: "3", page_name: "Gamma Termite", created_at: "2026-12-02T00:00:00Z", started_at: null, is_active: false, tags: ["video", "gancho"] }),
  ];
  const base = { search: "", filter: "all" as const, tag: null, sort: "recent" as const };
  const ids = (list: AdLike[]) => list.map((a) => a.ad_library_id);

  it("ordena por reciente: lo último que guardaste primero", () => {
    expect(ids(selectAds(ads, base, NOW))).toEqual(["2", "3", "1"]);
  });
  it("ordena por más días activo y deja sin fecha al final", () => {
    expect(ids(selectAds(ads, { ...base, sort: "longest" }, NOW))).toEqual(["2", "1", "3"]);
  });
  it("filtra favoritos, activos y terminados", () => {
    expect(ids(selectAds(ads, { ...base, filter: "favorites" }, NOW))).toEqual(["2"]);
    expect(ids(selectAds(ads, { ...base, filter: "active" }, NOW))).toEqual(["2", "1"]);
    expect(ids(selectAds(ads, { ...base, filter: "ended" }, NOW))).toEqual(["3"]);
  });
  it("filtra por etiqueta y la combina con el filtro", () => {
    expect(ids(selectAds(ads, { ...base, tag: "video" }, NOW))).toEqual(["3", "1"]);
    expect(ids(selectAds(ads, { ...base, tag: "video", filter: "active" }, NOW))).toEqual(["1"]);
  });
  it("el buscador mira marca, texto, etiquetas e ID sin distinguir mayúsculas", () => {
    expect(ids(selectAds(ads, { ...base, search: "hvac" }, NOW))).toEqual(["2"]);
    expect(ids(selectAds(ads, { ...base, search: "AC REPAIR" }, NOW))).toEqual(["2"]);
    expect(ids(selectAds(ads, { ...base, search: "gancho" }, NOW))).toEqual(["3"]);
    expect(ids(selectAds(ads, { ...base, search: "1" }, NOW))).toContain("1");
    expect(selectAds(ads, { ...base, search: "nada" }, NOW)).toEqual([]);
  });
  it("no modifica el arreglo original", () => {
    const copy = [...ads];
    selectAds(ads, { ...base, sort: "longest" }, NOW);
    expect(ads).toEqual(copy);
  });
  it("cuenta por filtro para los chips", () => {
    expect(countByFilter(ads)).toEqual({ all: 3, favorites: 1, active: 2, ended: 1 });
  });
});

describe("initials / hostOf", () => {
  it("saca las iniciales de la marca", () => {
    expect(initials("Gray Brothers Tree Service")).toBe("GB");
    expect(initials("Olipop")).toBe("OL");
    expect(initials("   ")).toBe("?");
  });
  it("muestra el dominio sin www y tolera URLs rotas", () => {
    expect(hostOf("https://www.example.com/oferta?x=1")).toBe("example.com");
    expect(hostOf("no es url")).toBe("");
  });
});

describe("relativeTime", () => {
  const now = new Date("2026-12-18T12:00:00Z");
  it("describe cuánto pasó en minutos, horas o días", () => {
    expect(relativeTime("2026-12-18T11:59:40Z", now)).toBe("hace un momento");
    expect(relativeTime("2026-12-18T11:15:00Z", now)).toBe("hace 45 min");
    expect(relativeTime("2026-12-18T07:00:00Z", now)).toBe("hace 5 h");
    expect(relativeTime("2026-12-15T12:00:00Z", now)).toBe("hace 3 d");
  });
  it("una fecha inválida no rompe", () => {
    expect(relativeTime("no-fecha", now)).toBe("hace un momento");
  });
});
