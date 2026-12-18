// Prueba de humo de chrome-extension/visual-ads/content.js: carga el script completo sobre una página simulada de la
// Biblioteca y mira lo que se pinta (botón y chip de días). El HTML es una aproximación, no una copia de Meta.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const read = (name: string) => readFileSync(resolve(__dirname, `../../chrome-extension/visual-ads/${name}`), "utf8");
const g = globalThis as unknown as Record<string, unknown>;

const IMG = "https://scontent-lax3-1.xx.fbcdn.net/v/t39.35426-6/ad.jpg";
const daysAgo = (n: number) => {
  const d = new Date(); d.setDate(d.getDate() - n);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};
const ad = (id: string, dates: string, status = "Active") => `
  <div class="card">
    <div><div>${status}</div><div>Library ID: ${id}</div><div>${dates}</div></div>
    <div><div>Acme HVAC</div><div>Sponsored</div></div>
    <div>Texto del anuncio</div>
    <img src="${IMG}?id=${id}" width="400" height="400">
  </div>`;

const chips = () =>
  Array.from(document.querySelectorAll(".va-host")).map((h) => {
    const root = (h as HTMLElement).shadowRoot!;
    const chip = root.querySelector(".chip") as HTMLElement;
    return { text: chip.textContent, long: chip.dataset.long, ended: chip.dataset.ended, hidden: chip.hidden, button: root.querySelector(".main")?.textContent };
  });

beforeAll(async () => {
  const load = (name: string) => { const m = { exports: {} as unknown }; new Function("module", "exports", "globalThis", read(name))(m, m.exports, g); return m.exports; };
  g.VAParse = load("parse.js");
  g.VAExtract = load("extract.js");
  (g as { chrome: unknown }).chrome = {
    runtime: {
      lastError: undefined,
      getManifest: () => ({ version: "test" }),
      sendMessage: (_msg: unknown, cb: (r: unknown) => void) => cb({ ok: true, data: { saved: [] } }),
    },
  };
  document.body.innerHTML = `<main>
    ${ad("111111111111", `Started running on ${daysAgo(10)}`)}
    ${ad("222222222222", `Started running on ${daysAgo(120)}`)}
    ${ad("333333333333", `${daysAgo(130)} - ${daysAgo(100)}`, "Inactive")}
    ${ad("444444444444", "")}
  </main>`;
  new Function(read("content.js"))();
  await new Promise((r) => setTimeout(r, 1000)); // la pasada de escaneo se programa a los 700 ms
});

afterAll(() => { delete g.chrome; delete g.VAParse; delete g.VAExtract; });

describe("content.js: botón y chip de días", () => {
  it("pone un botón Guardar por anuncio", () => {
    const all = chips();
    expect(all).toHaveLength(4);
    expect(all.every((c) => c.button === "Guardar")).toBe(true);
  });

  it("anuncio reciente: muestra los días, sin remarcar", () => {
    expect(chips()[0]).toMatchObject({ text: "10 días", long: "false", ended: "false", hidden: false });
  });

  it("anuncio que lleva más de 90 días: remarcado", () => {
    expect(chips()[1]).toMatchObject({ text: "120 días", long: "true", ended: "false", hidden: false });
  });

  it("anuncio terminado: cuenta del inicio al fin (no hasta hoy)", () => {
    expect(chips()[2]).toMatchObject({ text: "Terminado · 30 días", long: "false", ended: "true" });
  });

  it("sin fecha de inicio legible no se muestra chip", () => {
    expect(chips()[3].hidden).toBe(true);
  });
});
