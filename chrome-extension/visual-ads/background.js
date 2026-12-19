// Service worker de Visual Ads: único que habla con el CRM y único que baja la imagen para hacer la miniatura
// (con host_permissions de fbcdn.net, el fetch no choca con CORS; el content script sí chocaría).
"use strict";

const ENDPOINT = "https://rhlnjtrbydwzzuvqayfo.supabase.co/functions/v1/visual-ads-ingest";
const KEY_RE = /^vad_[0-9a-f]{48}$/;
const THUMB_MAX_W = 400;
const THUMB_MAX_H = 800;
const THUMB_TARGET_BYTES = 50_000; // miniatura chica: ~20–50 KB
const THUMB_HARD_BYTES = 140_000;  // el servidor rechaza más de 150 KB
const MEDIA_HOST = /(^|\.)(fbcdn\.net|fbsbx\.com|cdninstagram\.com)$/i;

async function getKey() {
  const { vadKey } = await chrome.storage.local.get("vadKey");
  return typeof vadKey === "string" ? vadKey : "";
}

/** Una llamada al CRM. Siempre devuelve { ok, data? , error?, code? } y nunca lanza. */
async function call(body, keyOverride) {
  const key = keyOverride ?? (await getKey());
  if (!KEY_RE.test(key)) return { ok: false, code: "no-key", error: "Falta la llave: pégala en las opciones de la extensión." };
  let res;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, code: "network", error: "No hay conexión con el CRM." };
  }
  const json = await res.json().catch(() => ({}));
  if (res.status === 401) return { ok: false, code: "bad-key", error: "Llave inválida o revocada: crea otra en el CRM." };
  if (res.status === 429) return { ok: false, code: "rate", error: "Demasiado rápido, espera un momento." };
  if (!res.ok) return { ok: false, code: "http", error: json.error || `Error ${res.status} del CRM.` };
  return { ok: true, data: json };
}

// ─── Miniatura ───────────────────────────────────────────────────────────────

function toBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Baja la imagen y la reduce a una miniatura JPEG chica: { data (base64), width, height }. Lanza Error con un texto legible. */
async function makeThumb(url) {
  let u;
  try { u = new URL(url); } catch { throw new Error("URL de imagen inválida"); }
  if (u.protocol !== "https:" || !MEDIA_HOST.test(u.hostname)) throw new Error("La imagen no es de Meta");

  let res;
  try { res = await fetch(u.toString(), { credentials: "omit" }); } catch { throw new Error("No se pudo bajar la imagen"); }
  if (!res.ok) throw new Error(`No se pudo bajar la imagen (${res.status})`);
  const bitmap = await createImageBitmap(await res.blob()).catch(() => { throw new Error("La imagen no se pudo leer"); });

  let scale = Math.min(1, THUMB_MAX_W / bitmap.width, THUMB_MAX_H / bitmap.height);
  for (let attempt = 0; attempt < 4; attempt++) {
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff"; // los PNG con transparencia no se vuelven negros en JPEG
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    for (const quality of [0.72, 0.6, 0.5, 0.4, 0.3]) {
      const blob = await canvas.convertToBlob({ type: "image/jpeg", quality });
      if (blob.size <= THUMB_TARGET_BYTES || (quality === 0.3 && blob.size <= THUMB_HARD_BYTES)) {
        bitmap.close?.();
        return { data: toBase64(new Uint8Array(await blob.arrayBuffer())), width: w, height: h };
      }
    }
    scale *= 0.75; // ni a calidad baja cabe: se reduce el tamaño y se reintenta
  }
  bitmap.close?.();
  throw new Error("La miniatura quedó demasiado pesada");
}

// ─── Mensajes del content script y de la página de opciones ──────────────────

async function handle(msg) {
  switch (msg.action) {
    case "ping":
      return call({ action: "ping" }, typeof msg.key === "string" ? msg.key : undefined);
    case "check":
      return call({ action: "check", ids: Array.isArray(msg.ids) ? msg.ids.slice(0, 100) : [] });
    case "tags":
      return call({ action: "tags" });
    case "remove":
      return call({ action: "remove", ad_library_id: msg.ad_library_id });
    case "save": {
      const body = { action: "save", ad: msg.ad, tags: Array.isArray(msg.tags) ? msg.tags : [] };
      if (Array.isArray(msg.untag) && msg.untag.length) body.untag = msg.untag;
      if (typeof msg.favorite === "boolean") body.favorite = msg.favorite;
      let thumbWarn = "";
      if (msg.thumbUrl) {
        try { body.thumbnail = await makeThumb(msg.thumbUrl); } catch (e) { thumbWarn = e && e.message ? e.message : "sin miniatura"; }
      }
      const r = await call(body);
      if (r.ok) { r.thumb = !!body.thumbnail; r.thumbWarn = thumbWarn; }
      return r;
    }
    case "options":
      chrome.runtime.openOptionsPage();
      return { ok: true };
    default:
      return { ok: false, error: "Acción desconocida" };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== "va") return;
  // Solo nuestras páginas: la Biblioteca de Anuncios (content script) o la página de opciones de la propia extensión.
  const url = sender.url || (sender.tab && sender.tab.url) || "";
  const fromLibrary = /^https:\/\/([a-z0-9-]+\.)*facebook\.com\/ads\/library\//.test(url);
  const fromOwn = url.startsWith(`chrome-extension://${chrome.runtime.id}/`);
  if (sender.id !== chrome.runtime.id || !(fromLibrary || fromOwn)) { sendResponse({ ok: false, error: "No permitido" }); return; }
  handle(msg).then(sendResponse, (e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
  return true; // la respuesta llega después
});

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());

// Al instalar o recargar la extensión, las pestañas de la Biblioteca que ya estaban abiertas se quedan con la copia
// anterior, desconectada (guardar falla sin llegar al CRM). Se recargan solas para tomar la versión nueva.
chrome.runtime.onInstalled.addListener(async () => {
  try {
    const tabs = await chrome.tabs.query({ url: "https://*.facebook.com/ads/library/*" });
    for (const t of tabs) if (t.id != null) chrome.tabs.reload(t.id).catch(() => {});
  } catch { /* sin pestañas o sin permiso: queda el botón «Recargar» en la página */ }
});
