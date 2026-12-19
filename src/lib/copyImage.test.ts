import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copyAdImage, imageSources } from "./copyImage";

const ORIGINAL = "https://scontent.xx.fbcdn.net/v/ad.jpg";
const POSTER = "https://scontent.xx.fbcdn.net/v/poster.jpg";
const THUMB = "https://x.supabase.co/storage/v1/object/sign/visual-ads/u/1.jpg?token=t";

describe("imageSources", () => {
  it("primero la imagen original y después la miniatura", () => {
    expect(imageSources([{ type: "image", url: ORIGINAL }], THUMB)).toEqual([
      { url: ORIGINAL, kind: "original" }, { url: THUMB, kind: "thumb" },
    ]);
  });

  it("de un video usa la portada; sin portada, solo la miniatura", () => {
    expect(imageSources([{ type: "video", url: "https://v.mp4", poster: POSTER }], THUMB)[0]).toEqual({ url: POSTER, kind: "original" });
    expect(imageSources([{ type: "video", url: "https://v.mp4" }], THUMB)).toEqual([{ url: THUMB, kind: "thumb" }]);
  });

  it("sin imagen ni miniatura no hay nada que copiar", () => {
    expect(imageSources([], undefined)).toEqual([]);
  });
});

describe("copyAdImage", () => {
  const written: Blob[] = [];
  const png = new Blob(["png"], { type: "image/png" });

  beforeEach(() => {
    written.length = 0;
    vi.stubGlobal("ClipboardItem", class {
      constructor(public items: Record<string, Promise<Blob>>) {}
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { write: async (items: { items: Record<string, Promise<Blob>> }[]) => { written.push(await items[0].items["image/png"]); } },
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("copia la original cuando todavía carga", async () => {
    const fetchMock = vi.fn(async () => new Response(png, { headers: { "content-type": "image/png" } }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(copyAdImage(imageSources([{ type: "image", url: ORIGINAL }], THUMB))).resolves.toBe("original");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(written[0].type).toBe("image/png");
  });

  it("si la URL de Meta caducó, copia la miniatura", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url === ORIGINAL ? new Response("", { status: 403 }) : new Response(png, { headers: { "content-type": "image/png" } }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(copyAdImage(imageSources([{ type: "image", url: ORIGINAL }], THUMB))).resolves.toBe("thumb");
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([ORIGINAL, THUMB]);
  });

  it("si ninguna carga, falla", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    await expect(copyAdImage(imageSources([{ type: "image", url: ORIGINAL }], THUMB))).rejects.toThrow();
  });

  it("avisa cuando el navegador no sabe copiar imágenes", async () => {
    vi.stubGlobal("ClipboardItem", undefined);
    await expect(copyAdImage([{ url: THUMB, kind: "thumb" }])).rejects.toThrow("Este navegador no copia imágenes");
  });
});
