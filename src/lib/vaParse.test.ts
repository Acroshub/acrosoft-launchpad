// Pruebas de chrome-extension/visual-ads/parse.js (funciones puras que interpretan el texto de la Biblioteca de Anuncios).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

type Parse = {
  extractLibraryId: (t: string) => string | null;
  findDates: (t: string) => { iso: string }[];
  parseMeta: (lines: string[]) => { is_active: boolean | null; started_at: string | null; ended_at: string | null };
  decodeLandingUrl: (href: string) => string;
  platformsFromLabels: (labels: string[]) => string[];
  parseTagInput: (raw: string) => string[];
  durationChip: (
    meta: { is_active?: boolean | null; started_at: string | null; ended_at: string | null },
    now?: Date,
  ) => { days: number; long: boolean; ended: boolean; text: string } | null;
  LONG_RUNNING_DAYS: number;
  normalizeTag: (raw: string) => string;
  searchTag: (href: string) => string;
  suggestTags: (o: { applied?: string[]; search?: string; recent?: string[]; crm?: string[] }, max?: number) => string[];
  versionsCount: (lines: string[]) => number | null;
  needsRefresh: (
    info: { refreshed_at?: string | null; is_active?: boolean; has_thumb?: boolean } | null | undefined,
    meta: { is_active: boolean | null } | null,
    now?: number,
  ) => boolean;
};

// El archivo es de la extensión (no un módulo del proyecto): se carga como lo cargaría un navegador.
function load(): Parse {
  const code = readFileSync(resolve(__dirname, "../../chrome-extension/visual-ads/parse.js"), "utf8");
  const mod = { exports: {} as unknown };
  new Function("module", "exports", code)(mod, mod.exports);
  return mod.exports as Parse;
}
const P = load();

describe("extractLibraryId", () => {
  it("lee el ID en inglés y en español", () => {
    expect(P.extractLibraryId("Library ID: 1234567890123")).toBe("1234567890123");
    expect(P.extractLibraryId("ID de la biblioteca: 987654321")).toBe("987654321");
    expect(P.extractLibraryId("Identificador de biblioteca 55555555")).toBe("55555555");
  });
  it("ignora texto sin ID o con números cortos", () => {
    expect(P.extractLibraryId("Library ID")).toBeNull();
    expect(P.extractLibraryId("Library ID: 123")).toBeNull();
    expect(P.extractLibraryId("")).toBeNull();
  });
});

describe("findDates", () => {
  it("entiende los formatos de la Biblioteca", () => {
    expect(P.findDates("Started running on Dec 10, 2026").map((d) => d.iso)).toEqual(["2026-12-10"]);
    expect(P.findDates("10 dic 2026").map((d) => d.iso)).toEqual(["2026-12-10"]);
    expect(P.findDates("Se empezó a publicar el 3 de septiembre de 2026").map((d) => d.iso)).toEqual(["2026-09-03"]);
    expect(P.findDates("2026-01-05").map((d) => d.iso)).toEqual(["2026-01-05"]);
  });
  it("devuelve un rango en orden y sin duplicar", () => {
    expect(P.findDates("Dec 10, 2026 - Dec 15, 2026").map((d) => d.iso)).toEqual(["2026-12-10", "2026-12-15"]);
  });
  it("descarta fechas imposibles", () => {
    expect(P.findDates("Feb 31, 2026")).toEqual([]);
    expect(P.findDates("Blah 10, 2026")).toEqual([]);
  });
});

describe("parseMeta", () => {
  it("anuncio activo: estado y fecha de inicio, sin fecha de fin", () => {
    const m = P.parseMeta(["Active", "Library ID: 1234567890123", "Started running on Dec 10, 2026", "Platforms", "Acme HVAC", "Sponsored"]);
    expect(m).toEqual({ is_active: true, started_at: "2026-12-10", ended_at: null });
  });
  it("anuncio terminado: lee el rango", () => {
    const m = P.parseMeta(["Inactive", "Library ID: 99999999", "Dec 10, 2026 - Dec 15, 2026", "Acme"]);
    expect(m).toEqual({ is_active: false, started_at: "2026-12-10", ended_at: "2026-12-15" });
  });
  it("en español", () => {
    const m = P.parseMeta(["Activo", "ID de la biblioteca: 123456789", "Se empezó a publicar el 10 dic 2026"]);
    expect(m).toEqual({ is_active: true, started_at: "2026-12-10", ended_at: null });
  });
  it("la palabra «active» o una fecha dentro del texto del anuncio no cuentan", () => {
    const m = P.parseMeta([
      "Library ID: 123456789", "Sponsored", "Acme", "We are active all week", "Cupón válido hasta Dec 31, 2026",
    ]);
    expect(m.is_active).toBeNull(); // no se pudo leer el estado: no se manda
    expect(m.started_at).toBeNull();
  });
  it("sin estado legible devuelve null y no inventa fechas", () => {
    expect(P.parseMeta(["Library ID: 123456789", "Sponsored"])).toEqual({ is_active: null, started_at: null, ended_at: null });
  });
});

describe("decodeLandingUrl", () => {
  it("saca el destino real del link de salida de Facebook", () => {
    expect(P.decodeLandingUrl("https://l.facebook.com/l.php?u=https%3A%2F%2Facme.com%2Fa%3Fx%3D1&h=abc")).toBe("https://acme.com/a?x=1");
  });
  it("deja pasar un link directo y descarta los de Facebook y los esquemas raros", () => {
    expect(P.decodeLandingUrl("https://acme.com/oferta")).toBe("https://acme.com/oferta");
    expect(P.decodeLandingUrl("https://www.facebook.com/acme")).toBe("");
    expect(P.decodeLandingUrl("javascript:alert(1)")).toBe("");
    expect(P.decodeLandingUrl("https://l.facebook.com/l.php?u=javascript%3Aalert(1)")).toBe("");
    expect(P.decodeLandingUrl("no es url")).toBe("");
  });
});

describe("platformsFromLabels y parseTagInput", () => {
  it("reconoce plataformas sin repetir", () => {
    expect(P.platformsFromLabels(["Facebook", "Instagram", "Facebook icon", "otra cosa"])).toEqual(["facebook", "instagram"]);
  });
  it("normaliza etiquetas: minúsculas, sin repetir, máximo 30", () => {
    expect(P.parseTagInput("Gancho, antes y después ,GANCHO;  ")).toEqual(["gancho", "antes y después"]);
    expect(P.parseTagInput(Array.from({ length: 40 }, (_, i) => `t${i}`).join(","))).toHaveLength(30);
    expect(P.parseTagInput("")).toEqual([]);
  });
});

describe("durationChip (días corriendo)", () => {
  const now = new Date(2026, 11, 18, 15, 30); // 18 dic 2026, hora local
  const active = (started_at: string | null) => P.durationChip({ is_active: true, started_at, ended_at: null }, now);

  it("el umbral es de 90 días", () => {
    expect(P.LONG_RUNNING_DAYS).toBe(90);
  });

  it("anuncio activo: cuenta desde el inicio hasta hoy", () => {
    expect(active("2026-12-10")).toEqual({ days: 8, long: false, ended: false, text: "8 días" });
  });

  it("remarca solo cuando PASA de 90 días: 90 no, 91 sí", () => {
    expect(active("2026-09-19")).toMatchObject({ days: 90, long: false }); // 19 sep → 18 dic = 90
    expect(active("2026-09-18")).toMatchObject({ days: 91, long: true });
    expect(active("2026-03-01")).toMatchObject({ days: 292, long: true, text: "292 días" });
  });

  it("textos de hoy y de un día", () => {
    expect(active("2026-12-18")?.text).toBe("hoy");
    expect(active("2026-12-17")?.text).toBe("1 día");
  });

  it("anuncio terminado: cuenta del inicio al fin, no hasta hoy", () => {
    const c = P.durationChip({ is_active: false, started_at: "2026-12-01", ended_at: "2026-12-05" }, now);
    expect(c).toEqual({ days: 4, long: false, ended: true, text: "Terminado · 4 días" });
  });

  it("un anuncio terminado que corrió más de 90 días también se remarca", () => {
    expect(P.durationChip({ is_active: false, started_at: "2026-01-01", ended_at: "2026-06-01" }, now))
      .toMatchObject({ days: 151, long: true, ended: true });
  });

  it("con el estado ilegible, una fecha de fin visible basta para saber que terminó", () => {
    expect(P.durationChip({ is_active: null, started_at: "2026-12-01", ended_at: "2026-12-05" }, now)).toMatchObject({ days: 4, ended: true });
    expect(P.durationChip({ is_active: null, started_at: "2026-12-01", ended_at: null }, now)).toMatchObject({ days: 17, ended: false });
  });

  it("sin fecha de inicio no hay chip, y un inicio futuro (diferencia de zona horaria) no da días negativos", () => {
    expect(active(null)).toBeNull();
    expect(active("2026-12-19")).toMatchObject({ days: 0, text: "hoy" });
  });
});

describe("versionsCount", () => {
  it("lee cuántos anuncios usan el mismo creativo", () => {
    expect(P.versionsCount(["Sponsored", "12 ads use this creative and text"])).toBe(12);
    expect(P.versionsCount(["1,250 ads use this creative and text"])).toBe(1250);
    expect(P.versionsCount(["8 anuncios usan este contenido y texto"])).toBe(8);
  });
  it("1 o ninguno no es señal", () => {
    expect(P.versionsCount(["1 ad uses this creative and text"])).toBeNull();
    expect(P.versionsCount(["This ad has multiple versions"])).toBeNull();
    expect(P.versionsCount([])).toBeNull();
  });
});

describe("searchTag", () => {
  const lib = "https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=US";
  it("lo que buscaste es la etiqueta", () => {
    expect(P.searchTag(`${lib}&q=Tree%20Service&search_type=keyword_unordered`)).toBe("tree service");
    expect(P.searchTag(`${lib}&q=%22hvac%22`)).toBe("hvac");
  });
  it("sin búsqueda, en un anunciante o en un anuncio suelto no hay etiqueta", () => {
    expect(P.searchTag(lib)).toBe("");
    expect(P.searchTag(`${lib}&q=Acme&view_all_page_id=123`)).toBe("");
    expect(P.searchTag("https://www.facebook.com/ads/library/?id=123456")).toBe("");
    expect(P.searchTag("https://www.facebook.com/otra?q=x")).toBe("");
    expect(P.searchTag("no es url")).toBe("");
  });
});

describe("suggestTags", () => {
  it("búsqueda, luego recientes, luego CRM; sin repetir ni las ya puestas", () => {
    expect(P.suggestTags({ applied: ["hvac"], search: "tree service", recent: ["gancho", "hvac"], crm: ["gancho", "ugc", "oferta"] }, 4))
      .toEqual(["tree service", "gancho", "ugc", "oferta"]);
  });
  it("si la búsqueda ya está puesta, no se sugiere", () => {
    expect(P.suggestTags({ applied: ["tree service"], search: "Tree Service", crm: ["ugc"] })).toEqual(["ugc"]);
  });
});

describe("needsRefresh (mantener al día lo guardado)", () => {
  const now = Date.parse("2026-12-18T12:00:00Z");
  const fresh = { refreshed_at: "2026-12-17T12:00:00Z", is_active: true, has_thumb: true };
  it("no renueva lo reciente, con miniatura y mismo estado", () => {
    expect(P.needsRefresh(fresh, { is_active: true }, now)).toBe(false);
    expect(P.needsRefresh(fresh, { is_active: null }, now)).toBe(false);
  });
  it("renueva si las URLs tienen más de 3 días o la fecha falta", () => {
    expect(P.needsRefresh({ ...fresh, refreshed_at: "2026-12-14T12:00:00Z" }, null, now)).toBe(true);
    expect(P.needsRefresh({ ...fresh, refreshed_at: null }, null, now)).toBe(true);
  });
  it("renueva si cambió el estado o le falta la miniatura", () => {
    expect(P.needsRefresh(fresh, { is_active: false }, now)).toBe(true);
    expect(P.needsRefresh({ ...fresh, has_thumb: false }, null, now)).toBe(true);
  });
  it("un anuncio no guardado nunca se renueva (no guarda nada solo)", () => {
    expect(P.needsRefresh(null, { is_active: false }, now)).toBe(false);
  });
});
