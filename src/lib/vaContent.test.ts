// Prueba de chrome-extension/visual-ads/content.js completo sobre una página simulada de la Biblioteca (el HTML es una
// aproximación, no una copia de Meta). Simula el CRM con un sendMessage falso y mira lo que se pinta y lo que se envía.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const read = (name: string) => readFileSync(resolve(__dirname, `../../chrome-extension/visual-ads/${name}`), "utf8");
const g = globalThis as unknown as Record<string, unknown>;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Msg = { action: string; ad?: { ad_library_id: string; media: unknown[] }; tags?: string[]; untag?: string[]; favorite?: boolean; thumbUrl?: string; ids?: string[] };
const sent: Msg[] = [];
const db = new Map<string, { tags: string[]; fav: boolean }>([["222222222222", { tags: ["hvac"], fav: true }]]);

const IMG = "https://scontent-lax3-1.xx.fbcdn.net/v/t39.35426-6/ad.jpg";
const daysAgo = (n: number) => {
  const d = new Date(); d.setDate(d.getDate() - n);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};
const ad = (id: string, dates: string, status = "Active", extra = "") => `
  <div class="card">
    <div><div>${status}</div><div>Library ID: ${id}</div><div>${dates}</div></div>
    <div><div>Acme HVAC</div><div>Sponsored</div>${extra}</div>
    <div>Texto del anuncio</div>
    <img src="${IMG}?id=${id}" width="400" height="400">
  </div>`;

const hosts = () => Array.from(document.querySelectorAll(".va-host")) as HTMLElement[];
const q = <T extends Element>(host: HTMLElement, sel: string) => host.shadowRoot!.querySelector(sel) as T;
const qa = (host: HTMLElement, sel: string) => Array.from(host.shadowRoot!.querySelectorAll(sel)) as HTMLElement[];
const cardOf = (i: number) => document.querySelectorAll(".card")[i] as HTMLElement;
const dock = () => (document.querySelector(".va-dock") as HTMLElement).shadowRoot!;

// CRM simulado: el anuncio 2 ya está guardado, con URLs viejas (hay que renovarlas).
function fakeCrm(msg: Msg) {
  sent.push(msg);
  switch (msg.action) {
    case "ping": return { ok: true, data: { ok: true } };
    case "tags": return { ok: true, data: { tags: [{ tag: "roofing", count: 4 }, { tag: "ugc", count: 2 }] } };
    case "check": return { ok: true, data: {
      saved: ["222222222222"],
      ads: [{ id: "222222222222", tags: ["hvac"], is_favorite: true, is_active: true, refreshed_at: "2026-01-01T00:00:00Z", has_thumb: true }],
    } };
    case "save": { // igual que el servidor real: suma etiquetas, quita las de untag, favorito solo si se manda
      const id = msg.ad!.ad_library_id;
      const cur = db.get(id) ?? { tags: [], fav: false };
      const tags = [...new Set([...cur.tags.filter((t) => !(msg.untag ?? []).includes(t)), ...(msg.tags ?? [])])];
      const fav = typeof msg.favorite === "boolean" ? msg.favorite : cur.fav;
      db.set(id, { tags, fav });
      return { ok: true, thumb: true, data: { ok: true, tags, is_favorite: fav } };
    }
    default: return { ok: true, data: {} };
  }
}

beforeAll(async () => {
  window.history.replaceState(null, "", "/ads/library/?active_status=all&country=US&q=Tree%20Service");
  const load = (name: string) => { const m = { exports: {} as unknown }; new Function("module", "exports", "globalThis", read(name))(m, m.exports, g); return m.exports; };
  g.VAParse = load("parse.js");
  g.VAExtract = load("extract.js");
  g.chrome = {
    runtime: {
      lastError: undefined,
      getManifest: () => ({ version: "test" }),
      sendMessage: (msg: Msg, cb: (r: unknown) => void) => setTimeout(() => cb(fakeCrm(msg)), 5),
    },
    storage: {
      local: { get: (_k: unknown, cb: (v: unknown) => void) => cb({}), set: () => {}, remove: () => {} },
      onChanged: { addListener: () => {} },
    },
  };
  document.body.innerHTML = `<main>
    ${ad("111111111111", `Started running on ${daysAgo(10)}`)}
    ${ad("222222222222", `Started running on ${daysAgo(120)}`, "Active", "<div>12 ads use this creative and text</div>")}
    ${ad("333333333333", `${daysAgo(130)} - ${daysAgo(100)}`, "Inactive")}
    ${ad("444444444444", "")}
  </main>`;
  new Function(read("content.js"))();
  await wait(1000); // la pasada de escaneo se programa a los 700 ms
});

afterAll(() => { delete g.chrome; delete g.VAParse; delete g.VAExtract; });

describe("chips sobre cada anuncio", () => {
  it("un control por anuncio; el que ya está guardado se ve como Guardado y con estrella", () => {
    const all = hosts();
    expect(all).toHaveLength(4);
    expect(q(all[0], ".save").textContent).toBe("Guardar");
    expect(q(all[1], ".save").textContent).toBe("Guardado");
    expect(q<HTMLElement>(all[1], ".save").dataset.fav).toBe("true");
  });

  it("días corriendo: normal, remarcado (+90), terminado y sin fecha", () => {
    const [a, b, c, d] = hosts().map((h) => qa(h, ".chip")[1]);
    expect(a.textContent).toBe("10 días");
    expect(a.dataset.tone).toBe("");
    expect(b.textContent).toBe("120 días");
    expect(b.dataset.tone).toBe("long");
    expect(c.textContent).toBe("30 días");
    expect(c.dataset.tone).toBe("ended");
    expect(d.hidden).toBe(true);
  });

  it("versiones del mismo creativo (×12) solo donde la Biblioteca lo dice", () => {
    const versions = hosts().map((h) => qa(h, ".chip")[0]);
    expect(versions[1].hidden).toBe(false);
    expect(versions[1].textContent).toBe("12");
    expect(versions[0].hidden).toBe(true);
  });
});

describe("barra flotante «+90 días»", () => {
  it("cuenta los de más de 90 días sobre el total y muestra la conexión", () => {
    expect(dock().querySelector(".count")!.textContent).toBe("1 / 4");
    expect((dock().querySelector(".status") as HTMLElement).dataset.s).toBe("ok");
    expect((dock().querySelector(".connect") as HTMLElement).hidden).toBe(true);
  });

  it("al encenderla atenúa los que no pasan de 90 días, y al apagarla los devuelve", () => {
    const toggle = dock().querySelector(".switch") as HTMLElement;
    toggle.click();
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(cardOf(0).style.opacity).toBe("0.2");
    expect(cardOf(1).style.opacity).toBe("");
    expect(cardOf(2).style.opacity).toBe("0.2");
    expect(cardOf(3).style.opacity).toBe("0.2");
    toggle.click();
    expect([0, 1, 2, 3].map((i) => cardOf(i).style.opacity)).toEqual(["", "", "", ""]);
  });
});

describe("guardar y etiquetar", () => {
  it("al guardar, lo que buscaste va como etiqueta y se pide la miniatura", async () => {
    q<HTMLButtonElement>(hosts()[0], ".save").click();
    await wait(80);
    const save = sent.find((m) => m.action === "save" && m.ad?.ad_library_id === "111111111111");
    expect(save?.tags).toEqual(["tree service"]);
    expect(save?.thumbUrl).toContain("fbcdn.net");
  });

  it("después se abre el panel con la etiqueta puesta y sugerencias del CRM", () => {
    const h = hosts()[0];
    expect(q(h, ".save").textContent).toBe("Guardado");
    expect(q<HTMLElement>(h, ".panel").hidden).toBe(false);
    expect(qa(h, ".tag").map((t) => t.textContent)).toEqual(["tree service"]);
    expect(qa(h, ".sug").map((t) => t.textContent)).toEqual(["roofing", "ugc"]);
  });

  it("tocar una sugerencia la añade y la quita de las sugerencias", async () => {
    const h = hosts()[0];
    qa(h, ".sug")[0].click();
    await wait(50);
    expect(qa(h, ".tag").map((t) => t.textContent)).toContain("roofing");
    expect(qa(h, ".sug").map((t) => t.textContent)).not.toContain("roofing");
    expect(sent.some((m) => m.action === "save" && m.tags?.[0] === "roofing")).toBe(true);
  });

  it("la × de una etiqueta la quita en el CRM", async () => {
    const h = hosts()[0];
    (qa(h, ".tag")[0].querySelector("button") as HTMLButtonElement).click();
    await wait(50);
    expect(sent.some((m) => m.action === "save" && m.untag?.[0] === "tree service")).toBe(true);
  });

  it("la estrella marca y desmarca favorito", async () => {
    const h = hosts()[0];
    q<HTMLButtonElement>(h, ".ib.fav").click();
    await wait(50);
    expect(sent.filter((m) => m.favorite === true)).toHaveLength(1);
    expect(q(h, ".ib.fav").getAttribute("data-on")).toBe("true");
    q<HTMLButtonElement>(h, ".ib.fav").click();
    await wait(50);
    expect(sent.filter((m) => m.favorite === false)).toHaveLength(1);
  });
});

describe("mantener al día lo guardado", () => {
  it("renueva solo el anuncio ya guardado con URLs viejas, sin tocar etiquetas ni favorito", async () => {
    await wait(2300); // renovaciones de a una, cada 2 s
    const refreshes = sent.filter((m) => m.action === "save" && m.ad?.ad_library_id === "222222222222");
    expect(refreshes).toHaveLength(1);
    expect(refreshes[0].tags).toEqual([]);
    expect(refreshes[0].untag).toEqual([]);
    expect(refreshes[0].favorite).toBeUndefined();
    // Los que no estaban guardados nunca se guardan solos
    expect(sent.some((m) => m.action === "save" && ["333333333333", "444444444444"].includes(m.ad?.ad_library_id ?? ""))).toBe(false);
  });
});

describe("extensión actualizada con la página vieja abierta", () => {
  it("guardar no da un error confuso: todos los botones pasan a «Recargar» y el punto se pone rojo", async () => {
    const rt = (g.chrome as { runtime: Record<string, unknown> }).runtime;
    // Así queda chrome.runtime en una copia desconectada: sin id y con lastError en cada mensaje.
    rt.id = undefined;
    rt.sendMessage = (_msg: Msg, cb: (r: unknown) => void) => setTimeout(() => {
      rt.lastError = { message: "Extension context invalidated." };
      cb(undefined);
      rt.lastError = undefined;
    }, 5);
    q<HTMLButtonElement>(hosts()[3], ".save").click();
    await wait(50);
    expect(hosts().map((h) => q(h, ".save").textContent)).toEqual(["Recargar", "Recargar", "Recargar", "Recargar"]);
    expect(hosts().every((h) => q<HTMLElement>(h, ".panel").hidden)).toBe(true);
    expect((dock().querySelector(".status") as HTMLElement).dataset.s).toBe("offline");
  });
});
