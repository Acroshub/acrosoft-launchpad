// «Copiar imagen» de Visual Ads: pone la imagen del anuncio en el portapapeles para pegarla en otra app.
// Se intenta primero la original de Meta (mejor resolución, pero su URL caduca) y, si no baja, la miniatura propia.
import type { VisualAdMedia } from "./visualAds";

export interface ImageSource { url: string; kind: "original" | "thumb" }

/** De dónde sacar la imagen, en orden: la primera imagen del anuncio (o la portada del video) y luego la miniatura. */
export function imageSources(media: VisualAdMedia[], thumbUrl: string | undefined): ImageSource[] {
  const out: ImageSource[] = [];
  const first = media.find((m) => m.type === "image" ? !!m.url : !!m.poster);
  const original = first ? (first.type === "image" ? first.url : first.poster) : undefined;
  if (original) out.push({ url: original, kind: "original" });
  if (thumbUrl && thumbUrl !== original) out.push({ url: thumbUrl, kind: "thumb" });
  return out;
}

const FETCH_TIMEOUT_MS = 8000;

async function download(url: string): Promise<Blob> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { mode: "cors", credentials: "omit", referrerPolicy: "no-referrer", signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    if (!blob.type.startsWith("image/") && blob.type !== "application/octet-stream") throw new Error("No es una imagen");
    return blob;
  } finally {
    clearTimeout(timer);
  }
}

/** El portapapeles del navegador solo acepta PNG: cualquier otro formato se redibuja en un canvas. */
async function toPng(blob: Blob): Promise<Blob> {
  if (blob.type === "image/png") return blob;
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
  bitmap.close?.();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo convertir la imagen"))), "image/png"));
}

/** Baja la primera fuente que funcione y la devuelve en PNG, con el tipo de fuente que se usó. */
export async function fetchFirstPng(sources: ImageSource[]): Promise<{ png: Blob; kind: ImageSource["kind"] }> {
  let last: unknown = new Error("El anuncio no tiene imagen");
  for (const s of sources) {
    try { return { png: await toPng(await download(s.url)), kind: s.kind }; } catch (e) { last = e; }
  }
  throw last;
}

/**
 * Copia la imagen al portapapeles. El `write` se llama en el mismo toque del usuario (Safari lo exige) con la imagen
 * todavía como promesa; devuelve qué se copió: la original o la miniatura.
 */
export async function copyAdImage(sources: ImageSource[]): Promise<ImageSource["kind"]> {
  if (sources.length === 0) throw new Error("El anuncio no tiene imagen");
  if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) throw new Error("Este navegador no copia imágenes");
  const result = fetchFirstPng(sources);
  result.catch(() => {}); // el error se lanza abajo, desde el await del write
  await navigator.clipboard.write([new ClipboardItem({ "image/png": result.then((r) => r.png) })]);
  return (await result).kind;
}
