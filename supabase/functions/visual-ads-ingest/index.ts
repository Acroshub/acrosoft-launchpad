// Recibe los anuncios que la extensión de Chrome guarda desde la Biblioteca de Anuncios de Meta (Visual Ads, solo superadmin).
//  - { action: "ping" }                       → comprueba que la llave sirve (la extensión lo usa en «Probar conexión»).
//  - { action: "check", ids: ["123", …] }     → cuáles de esos anuncios ya están guardados, con sus etiquetas, favorito,
//                                               estado y cuándo se renovaron sus URLs (la extensión las renueva si caducan).
//  - { action: "tags" }                       → las etiquetas que ya usas, las más usadas primero (sugerencias).
//  - { action: "save", ad, thumbnail?, tags?, untag?, favorite?, is_favorite? } → guarda o actualiza UN anuncio (nunca en lote).
//  - { action: "remove", ad_library_id }      → quita un anuncio guardado y su miniatura.
// Se guardan REFERENCIAS (URLs de imagen/video de Meta, que caducan) y una miniatura chica propia en el bucket privado visual-ads.
// verify_jwt = false: la autenticación es la llave de la extensión (Authorization: Bearer vad_…), de la que solo se guarda el hash.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

// La llave viaja en una cabecera (no en cookies), así que el origen de la extensión (chrome-extension://…) no necesita lista blanca.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, content-type, x-client-info, apikey",
  "Access-Control-Max-Age": "86400",
};

const MAX_BODY_BYTES = 450_000;
const MAX_THUMB_BYTES = 150_000;
const MEDIA_HOSTS = [".fbcdn.net", ".facebook.com", ".fbsbx.com", ".cdninstagram.com"];

const respond = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// ─── Validación ──────────────────────────────────────────────────────────────

const str = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** URL del creativo: solo https y solo dominios de Meta (la extensión nunca debería mandar otra cosa). */
function mediaUrl(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 2500) return null;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:") return null;
    return MEDIA_HOSTS.some((h) => u.hostname.endsWith(h)) ? u.toString() : null;
  } catch { return null; }
}

/** Destino del anuncio: cualquier http(s). Se guarda como texto, nunca se visita desde el servidor. */
function landing(v: unknown): string {
  if (typeof v !== "string" || v.length > 2000) return "";
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : "";
  } catch { return ""; }
}

function isoDate(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : v;
}

function normTags(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out = new Set<string>();
  for (const t of v) {
    const tag = typeof t === "string" ? t.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 40) : "";
    if (tag) out.add(tag);
  }
  return [...out].slice(0, 30);
}

interface MediaItem { type: "image" | "video"; url: string; poster?: string }

function normMedia(v: unknown): MediaItem[] {
  if (!Array.isArray(v)) return [];
  const out: MediaItem[] = [];
  for (const m of v.slice(0, 20)) {
    const url = mediaUrl((m as any)?.url);
    if (!url) continue;
    const item: MediaItem = { type: (m as any)?.type === "video" ? "video" : "image", url };
    const poster = mediaUrl((m as any)?.poster);
    if (poster) item.poster = poster;
    out.push(item);
  }
  return out;
}

// ─── Autenticación por llave ─────────────────────────────────────────────────

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function authenticate(req: Request): Promise<{ keyId: string; userId: string } | null> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
  if (!/^vad_[0-9a-f]{48}$/.test(token)) return null;
  const { data } = await supabase.from("crm_extension_keys").select("id, user_id")
    .eq("key_hash", await sha256Hex(token)).is("revoked_at", null).maybeSingle();
  return data ? { keyId: data.id, userId: data.user_id } : null;
}

// ─── Miniatura ───────────────────────────────────────────────────────────────

function decodeThumb(t: any): { bytes: Uint8Array; ext: "jpg" | "webp"; mime: string; w: number; h: number } | null {
  if (!t || typeof t.data !== "string") return null;
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(t.data), (c) => c.charCodeAt(0)); } catch { return null; }
  if (bytes.length < 100 || bytes.length > MAX_THUMB_BYTES) return null;
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isWebp = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  if (!isJpeg && !isWebp) return null; // el tipo se decide por los bytes, no por lo que diga el cliente
  const w = Math.round(Number(t.width)), h = Math.round(Number(t.height));
  if (!(w >= 1 && w <= 4000 && h >= 1 && h <= 4000)) return null;
  return { bytes, ext: isJpeg ? "jpg" : "webp", mime: isJpeg ? "image/jpeg" : "image/webp", w, h };
}

// ─── Acciones ────────────────────────────────────────────────────────────────

async function check(userId: string, ids: unknown) {
  const list = (Array.isArray(ids) ? ids : []).filter((x) => typeof x === "string" && /^[0-9]{5,25}$/.test(x)).slice(0, 100);
  if (list.length === 0) return respond({ saved: [] });
  const { data, error } = await supabase.from("crm_visual_ads")
    .select("ad_library_id, tags, is_favorite, is_active, media_refreshed_at, thumb_path")
    .eq("user_id", userId).in("ad_library_id", list);
  if (error) { console.error("check", error.message); return respond({ error: "No se pudo consultar" }, 500); }
  const rows = data ?? [];
  return respond({
    saved: rows.map((r) => r.ad_library_id),
    ads: rows.map((r) => ({
      id: r.ad_library_id, tags: r.tags ?? [], is_favorite: !!r.is_favorite, is_active: !!r.is_active,
      refreshed_at: r.media_refreshed_at, has_thumb: !!r.thumb_path,
    })),
  });
}

/** Etiquetas en uso, las más usadas primero: la extensión las sugiere al etiquetar. */
async function tags(userId: string) {
  const { data, error } = await supabase.from("crm_visual_ads").select("tags").eq("user_id", userId).limit(5000);
  if (error) { console.error("tags", error.message); return respond({ error: "No se pudo consultar" }, 500); }
  const counts = new Map<string, number>();
  for (const r of data ?? []) for (const t of (r.tags ?? []) as string[]) counts.set(t, (counts.get(t) ?? 0) + 1);
  const list = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 60);
  return respond({ tags: list.map(([tag, count]) => ({ tag, count })) });
}

async function save(userId: string, body: any) {
  const ad = body?.ad ?? {};
  const adId = str(ad.ad_library_id, 25);
  if (!/^[0-9]{5,25}$/.test(adId)) return respond({ error: "ID de anuncio inválido" }, 400);

  const media = normMedia(ad.media);
  const format = ad.format === "video" || ad.format === "carousel" ? ad.format : "image";
  const pageId = str(ad.page_id, 25);
  const platforms = (Array.isArray(ad.platforms) ? ad.platforms : [])
    .map((p: unknown) => str(p, 30).toLowerCase()).filter(Boolean).slice(0, 10);

  const row: Record<string, unknown> = {
    page_id: /^[0-9]{3,25}$/.test(pageId) ? pageId : null,
    page_name: str(ad.page_name, 200),
    body: str(ad.body, 5000),
    headline: str(ad.headline, 500),
    cta: str(ad.cta, 100),
    landing_url: landing(ad.landing_url),
    platforms,
    format,
    is_active: ad.is_active !== false,
    started_at: isoDate(ad.started_at),
    ended_at: isoDate(ad.ended_at),
    media,
    media_refreshed_at: new Date().toISOString(),
  };

  const { data: existing, error: readErr } = await supabase.from("crm_visual_ads")
    .select("id, tags, is_favorite, thumb_path, ended_at").eq("user_id", userId).eq("ad_library_id", adId).maybeSingle();
  if (readErr) { console.error("save/read", readErr.message); return respond({ error: "No se pudo guardar" }, 500); }

  // Volver a guardar nunca borra lo que ya tenías: las etiquetas se suman (solo se quitan las de `untag`, pedidas a mano)
  // y el favorito solo cambia si se manda `favorite` explícito (`is_favorite: true` antiguo solo lo enciende).
  const untag = new Set(normTags(body?.untag));
  row.tags = [...new Set([...(existing?.tags ?? []).filter((t: string) => !untag.has(t)), ...normTags(body?.tags)])].slice(0, 30);
  row.is_favorite = typeof body?.favorite === "boolean" ? body.favorite : !!existing?.is_favorite || body?.is_favorite === true;

  const thumb = decodeThumb(body?.thumbnail);
  if (body?.thumbnail && !thumb) return respond({ error: "Miniatura inválida" }, 400);
  if (thumb) {
    const path = `${userId}/${adId}.${thumb.ext}`;
    const { error: upErr } = await supabase.storage.from("visual-ads")
      .upload(path, thumb.bytes, { contentType: thumb.mime, upsert: true, cacheControl: "31536000" });
    if (upErr) { console.error("save/upload", upErr.message); return respond({ error: "No se pudo guardar la miniatura" }, 500); }
    if (existing?.thumb_path && existing.thumb_path !== path) {
      await supabase.storage.from("visual-ads").remove([existing.thumb_path]); // cambió de formato: no dejar huérfana la anterior
    }
    row.thumb_path = path; row.thumb_w = thumb.w; row.thumb_h = thumb.h;
  }

  if (existing) {
    // Al volver a guardar, un dato vacío significa «no pude leerlo esta vez»: nunca pisa el que ya estaba guardado.
    const filled = (v: unknown) => !(v === "" || v === null || v === undefined || (Array.isArray(v) && v.length === 0));
    const patch: Record<string, unknown> = { tags: row.tags, is_favorite: row.is_favorite };
    for (const k of ["page_id", "page_name", "body", "headline", "cta", "landing_url", "platforms", "started_at", "media"]) {
      if (filled(row[k])) patch[k] = row[k];
    }
    if (patch.media) patch.media_refreshed_at = row.media_refreshed_at; // las URLs nuevas son las vigentes
    if (ad.format === "image" || ad.format === "video" || ad.format === "carousel") patch.format = format;
    if (typeof ad.is_active === "boolean") {
      patch.is_active = ad.is_active;
      patch.ended_at = ad.is_active ? null : (row.ended_at ?? existing.ended_at); // si volvió a estar activo, ya no tiene fecha de fin
    } else if (filled(row.ended_at)) patch.ended_at = row.ended_at;
    if (thumb) { patch.thumb_path = row.thumb_path; patch.thumb_w = row.thumb_w; patch.thumb_h = row.thumb_h; }
    const { error } = await supabase.from("crm_visual_ads").update(patch).eq("id", existing.id);
    if (error) { console.error("save/update", error.message); return respond({ error: "No se pudo guardar" }, 500); }
    return respond({ ok: true, id: existing.id, created: false, tags: row.tags, is_favorite: row.is_favorite });
  }
  const { data, error } = await supabase.from("crm_visual_ads")
    .insert({ ...row, user_id: userId, ad_library_id: adId }).select("id").single();
  if (error) { console.error("save/insert", error.message); return respond({ error: "No se pudo guardar" }, 500); }
  return respond({ ok: true, id: data.id, created: true, tags: row.tags, is_favorite: row.is_favorite });
}

/** Quita un anuncio guardado y su miniatura (desmarcar desde la extensión). */
async function remove(userId: string, adId: unknown) {
  if (typeof adId !== "string" || !/^[0-9]{5,25}$/.test(adId)) return respond({ error: "ID de anuncio inválido" }, 400);
  const { data: row, error: readErr } = await supabase.from("crm_visual_ads").select("id, thumb_path")
    .eq("user_id", userId).eq("ad_library_id", adId).maybeSingle();
  if (readErr) { console.error("remove/read", readErr.message); return respond({ error: "No se pudo quitar" }, 500); }
  if (!row) return respond({ ok: true, removed: false });
  if (row.thumb_path) await supabase.storage.from("visual-ads").remove([row.thumb_path]);
  const { error } = await supabase.from("crm_visual_ads").delete().eq("id", row.id);
  if (error) { console.error("remove/delete", error.message); return respond({ error: "No se pudo quitar" }, 500); }
  return respond({ ok: true, removed: true });
}

// ─── Entrada ─────────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return respond({ error: "Método no permitido" }, 405);

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? req.headers.get("x-real-ip") ?? "unknown";
  const { data: allowed } = await supabase.rpc("check_rate_limit", { p_key: `visual-ads-ingest:${ip}`, p_window_seconds: 600, p_max_count: 300 });
  if (allowed === false) return respond({ error: "Demasiadas peticiones, espera un momento" }, 429);

  const auth = await authenticate(req);
  if (!auth) return respond({ error: "Llave inválida o revocada" }, 401);

  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return respond({ error: "Petición demasiado grande" }, 413);
  let body: any;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) return respond({ error: "Petición demasiado grande" }, 413);
    body = JSON.parse(text);
  } catch { return respond({ error: "JSON inválido" }, 400); }

  // Marca de uso (sin esperar: no frena la respuesta)
  supabase.from("crm_extension_keys").update({ last_used_at: new Date().toISOString() }).eq("id", auth.keyId).then(() => {}, () => {});

  const action = body?.action ?? "save";
  if (action === "ping") return respond({ ok: true });
  if (action === "check") return await check(auth.userId, body?.ids);
  if (action === "tags") return await tags(auth.userId);
  if (action === "save") return await save(auth.userId, body);
  if (action === "remove") return await remove(auth.userId, body?.ad_library_id);
  return respond({ error: "Acción desconocida" }, 400);
});
