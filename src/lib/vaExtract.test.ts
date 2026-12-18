// Pruebas de chrome-extension/visual-ads/extract.js sobre una página simulada de la Biblioteca de Anuncios.
// OJO: el HTML de abajo es una aproximación de cómo luce la Biblioteca, no una copia. Protege la lógica (tarjeta, textos,
// medios); si Meta cambia su diseño, el botón «Diagnóstico» de la extensión vuelca lo que ve realmente.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

type Media = { type: "image" | "video"; url: string; poster?: string };
type Ad = Record<string, unknown> & { media: Media[] };
type Anchor = { el: Element; id: string };
type Extract = {
  findAnchors: (d: Document) => Anchor[];
  findCard: (a: Anchor, all: Anchor[], d: Document) => Element | null;
  extractAd: (card: Element, id: string) => Ad;
  pickThumbSource: (m: Media[]) => string;
  readBadges: (card: Element, now?: Date) => { versions: number | null; dur: { days: number; long: boolean } | null; meta: { is_active: boolean | null } };
  readDuration: (card: Element, now?: Date) => { days: number; long: boolean; ended: boolean; text: string } | null;
};

function loadFile(name: string, g: Record<string, unknown>) {
  const code = readFileSync(resolve(__dirname, `../../chrome-extension/visual-ads/${name}`), "utf8");
  const mod = { exports: {} as unknown };
  new Function("module", "exports", "globalThis", code)(mod, mod.exports, g);
  return mod.exports;
}

let X: Extract;
beforeAll(() => {
  const g = globalThis as unknown as Record<string, unknown>;
  g.VAParse = loadFile("parse.js", g);
  X = loadFile("extract.js", g) as Extract;
});

const IMG = "https://scontent-lax3-1.xx.fbcdn.net/v/t39.35426-6/ad_one.jpg?oe=6A000000&oh=abc";
const IMG_SMALL_VERSION = "https://scontent-lax3-1.xx.fbcdn.net/v/t39.35426-6/ad_one.jpg?stp=dst-jpg_s320x320&oe=6A000000";
const AVATAR = "https://scontent-lax3-1.xx.fbcdn.net/v/t39.30808-1/avatar.jpg";
const POSTER = "https://scontent-lax3-1.xx.fbcdn.net/v/t15.5256-10/poster_two.jpg";
const VIDEO = "https://video-lax3-1.xx.fbcdn.net/o1/v/t2/f2/m366/video_two.mp4?oe=6A000000";

const card = (o: { id: string; status: string; dates: string; name: string; body: string; media: string; domain: string; headline: string; cta: string; pageId: string }) => `
  <div class="card">
    <div><div>${o.status}</div>
      <div>Library ID: ${o.id}</div>
      <div>${o.dates}</div>
      <div><span>Platforms</span></div>
      <button>See ad details</button></div>
    <div><a href="https://www.facebook.com/${o.pageId}/"><img src="${AVATAR}" width="40" height="40" alt="${o.name}"></a>
      <div><a href="https://www.facebook.com/${o.pageId}/">${o.name}</a><div>Sponsored</div></div></div>
    <div><div>${o.body}</div></div>
    ${o.media}
    <a href="https://l.facebook.com/l.php?u=${encodeURIComponent(`https://${o.domain}/oferta?utm=x`)}&h=1">
      <div>${o.domain.toUpperCase()}</div><div>${o.headline}</div><div>${o.cta}</div></a>
  </div>`;

const ONE = card({
  id: "111111111111", status: "Active", dates: "Started running on Dec 10, 2026", name: "Acme HVAC",
  body: "Aire acondicionado en 24 horas.<br>Llámanos hoy.",
  media: `<img src="${IMG}" width="500" height="500"><img src="${IMG_SMALL_VERSION}" width="500" height="500">`,
  domain: "acmehvac.com", headline: "Instalación gratis", cta: "Learn more", pageId: "100123456789",
});
const TWO = card({
  id: "222222222222", status: "Inactive", dates: "Dec 1, 2026 - Dec 5, 2026", name: "Beta Roofing",
  body: "Techos nuevos.", media: `<video src="${VIDEO}" poster="${POSTER}" width="500" height="500"></video>`,
  domain: "betaroofing.com", headline: "Cotización", cta: "Get quote", pageId: "100987654321",
});

beforeEach(() => { document.body.innerHTML = `<main>${ONE}${TWO}</main>`; });

const cards = () => {
  const anchors = X.findAnchors(document);
  return anchors.map((a) => ({ a, card: X.findCard(a, anchors, document) }));
};

describe("localizar anuncios", () => {
  it("encuentra un ID por anuncio y una tarjeta distinta para cada uno", () => {
    const found = cards();
    expect(found.map((f) => f.a.id)).toEqual(["111111111111", "222222222222"]);
    expect(found[0].card).not.toBeNull();
    expect(found[1].card).not.toBeNull();
    expect(found[0].card).not.toBe(found[1].card);
    expect(found[0].card!.textContent).toContain("Acme HVAC");
    expect(found[0].card!.textContent).not.toContain("Beta Roofing");
  });

  it("une la etiqueta y el número cuando vienen en nodos separados", () => {
    document.body.innerHTML = `<main><div><span>Library ID:</span> <span>555555555555</span></div><img src="${IMG}" width="400"></main>`;
    expect(X.findAnchors(document).map((a) => a.id)).toEqual(["555555555555"]);
  });

  it("no pone botón mientras el anuncio no tiene su imagen cargada", () => {
    document.body.innerHTML = `<main>${ONE.replace(/<img src="https:\/\/scontent[^>]*width="500"[^>]*>/g, "")}${TWO}</main>`;
    const found = cards();
    expect(found[0].card).toBeNull();
    expect(found[1].card).not.toBeNull();
  });

  it("también funciona en la página de un solo anuncio", () => {
    document.body.innerHTML = `<main>${ONE}</main>`;
    const [only] = cards();
    expect(only.card).not.toBeNull();
  });
});

describe("leer un anuncio", () => {
  it("anuncio con imagen: texto, anunciante, destino y estado", () => {
    const [one] = cards();
    const ad = X.extractAd(one.card!, one.a.id);
    expect(ad.ad_library_id).toBe("111111111111");
    expect(ad.page_name).toBe("Acme HVAC");
    expect(ad.page_id).toBe("100123456789");
    expect(ad.body).toBe("Aire acondicionado en 24 horas.\nLlámanos hoy.");
    expect(ad.headline).toBe("Instalación gratis");
    expect(ad.cta).toBe("Learn more");
    expect(ad.landing_url).toBe("https://acmehvac.com/oferta?utm=x");
    expect(ad.is_active).toBe(true);
    expect(ad.started_at).toBe("2026-12-10");
    expect(ad.ended_at).toBeNull();
    expect(ad.format).toBe("image");
  });

  it("el mismo archivo en dos resoluciones cuenta una vez y el avatar no es el creativo", () => {
    const [one] = cards();
    const ad = X.extractAd(one.card!, one.a.id);
    expect(ad.media).toHaveLength(1);
    expect(ad.media[0].url).toBe(IMG);
    expect(ad.media.some((m) => m.url === AVATAR)).toBe(false);
    expect(X.pickThumbSource(ad.media)).toBe(IMG);
  });

  it("anuncio terminado con video: formato, póster, rango de fechas y sin is_active=true", () => {
    const two = cards()[1];
    const ad = X.extractAd(two.card!, two.a.id);
    expect(ad.format).toBe("video");
    expect(ad.media).toEqual([{ type: "video", url: VIDEO, poster: POSTER }]);
    expect(X.pickThumbSource(ad.media)).toBe(POSTER);
    expect(ad.is_active).toBe(false);
    expect(ad.started_at).toBe("2026-12-01");
    expect(ad.ended_at).toBe("2026-12-05");
    expect(ad.page_name).toBe("Beta Roofing");
    expect(ad.cta).toBe("Get quote");
  });

  it("varias imágenes distintas = carrusel", () => {
    const other = "https://scontent-lax3-1.xx.fbcdn.net/v/t39.35426-6/ad_other.jpg";
    document.body.innerHTML = `<main>${card({
      id: "333333333333", status: "Active", dates: "Started running on Dec 2, 2026", name: "Gamma Plumbing", body: "Mira el antes y después.",
      media: `<img src="${IMG}" width="300"><img src="${other}" width="300">`, domain: "gamma.com", headline: "Plomería", cta: "Book now", pageId: "100555",
    })}</main>`;
    const [one] = cards();
    const ad = X.extractAd(one.card!, one.a.id);
    expect(ad.format).toBe("carousel");
    expect(ad.media.map((m) => m.url)).toEqual([IMG, other]);
  });

  it("nunca devuelve URLs que no sean de Meta ni de http", () => {
    document.body.innerHTML = `<main>${ONE.replace(IMG, "https://evil.example.com/x.jpg").replace(IMG_SMALL_VERSION, "http://scontent.xx.fbcdn.net/y.jpg")}</main>`;
    const [one] = cards();
    expect(one.card).toBeNull(); // sin creativo válido no hay tarjeta
  });

  it("si no se lee el estado, no manda is_active", () => {
    document.body.innerHTML = `<main>${ONE.replace(">Active<", ">Otra cosa<")}</main>`;
    const [one] = cards();
    expect("is_active" in X.extractAd(one.card!, one.a.id)).toBe(false);
  });
});

describe("días corriendo en la tarjeta", () => {
  const now = new Date(2026, 11, 18, 12, 0);

  it("lee la fecha de inicio del texto de la tarjeta y cuenta los días", () => {
    const [one] = cards(); // «Started running on Dec 10, 2026»
    expect(X.readDuration(one.card!, now)).toEqual({ days: 8, long: false, ended: false, text: "8 días" });
  });

  it("anuncio terminado: del inicio al fin", () => {
    const two = cards()[1]; // «Dec 1, 2026 - Dec 5, 2026», Inactive
    expect(X.readDuration(two.card!, now)).toEqual({ days: 4, long: false, ended: true, text: "Terminado · 4 días" });
  });

  it("un anuncio que lleva más de 90 días queda remarcado", () => {
    document.body.innerHTML = `<main>${ONE.replace("Dec 10, 2026", "Jul 1, 2026")}</main>`;
    const [one] = cards();
    expect(X.readDuration(one.card!, now)).toMatchObject({ days: 170, long: true });
  });

  it("si la tarjeta no muestra fecha de inicio, no hay chip", () => {
    document.body.innerHTML = `<main>${ONE.replace("Started running on Dec 10, 2026", "")}</main>`;
    const [one] = cards();
    expect(X.readDuration(one.card!, now)).toBeNull();
  });
});

describe("readBadges", () => {
  it("días, versiones y estado con una sola lectura", () => {
    document.body.innerHTML = `<main>${ONE.replace("<div>Sponsored</div>", "<div>Sponsored</div><div>12 ads use this creative and text</div>")}</main>`;
    const [one] = cards();
    const b = X.readBadges(one.card!, new Date(2026, 11, 18));
    expect(b.versions).toBe(12);
    expect(b.dur).toMatchObject({ days: 8, long: false });
    expect(b.meta.is_active).toBe(true);
  });
  it("el texto de versiones no se cuela en el cuerpo del anuncio", () => {
    document.body.innerHTML = `<main>${ONE.replace("<div>Sponsored</div>", "<div>Sponsored</div><div>12 ads use this creative and text</div>")}</main>`;
    const [one] = cards();
    expect(X.extractAd(one.card!, one.a.id).body).not.toContain("ads use");
  });
});
