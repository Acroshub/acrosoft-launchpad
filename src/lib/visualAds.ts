// Visual Ads: lógica pura del tablero (días activo, filtros, etiquetas). Sin React ni Supabase para poder probarla.

export interface VisualAdMedia { type: "image" | "video"; url: string; poster?: string }

/** Lo mínimo que necesitan estas funciones de un anuncio guardado. */
export interface AdLike {
  ad_library_id: string;
  page_name: string;
  body: string;
  headline: string;
  tags: string[];
  is_favorite: boolean;
  is_active: boolean;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
}

export type AdFilter = "all" | "favorites" | "active" | "ended";
export type AdSort = "recent" | "longest";

/** Link público del anuncio en la Biblioteca (se abre sin cuenta). Nunca se usa el `ad_snapshot_url` de la API: lleva el token dentro. */
export const libraryUrl = (adLibraryId: string) => `https://www.facebook.com/ads/library/?id=${encodeURIComponent(adLibraryId)}`;

/** «2026-11-01» → número de día (UTC) para restar fechas sin líos de zona horaria ni de horario de verano. */
const dayNumber = (iso: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86_400_000) : null;
};
const todayNumber = (now: Date) => Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000);

/** Días que lleva (o llevó) corriendo el anuncio. null si no se conoce la fecha de inicio. */
export function daysRunning(ad: Pick<AdLike, "started_at" | "ended_at" | "is_active">, now = new Date()): number | null {
  const start = ad.started_at ? dayNumber(ad.started_at) : null;
  if (start === null) return null;
  const endFromAd = !ad.is_active && ad.ended_at ? dayNumber(ad.ended_at) : null;
  const end = endFromAd ?? todayNumber(now);
  return Math.max(0, end - start);
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** «Activo · 190 días», «Terminado · 9 días» o solo el estado si no hay fecha de inicio. */
export function durationLabel(ad: Pick<AdLike, "started_at" | "ended_at" | "is_active">, now = new Date()): string {
  const state = ad.is_active ? "Activo" : "Terminado";
  const days = daysRunning(ad, now);
  if (days === null) return state;
  return `${state} · ${days === 0 ? "hoy" : plural(days, "día", "días")}`;
}

/** Misma normalización que hace la Edge Function: minúsculas, espacios simples, 40 caracteres. */
export const normalizeTag = (raw: string): string => raw.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 40);

/** Etiquetas en uso con cuántos anuncios las llevan, las más usadas primero. */
export function tagCounts(ads: Pick<AdLike, "tags">[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const ad of ads) for (const t of ad.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts.entries()].map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export function countByFilter(ads: Pick<AdLike, "is_favorite" | "is_active">[]): Record<AdFilter, number> {
  return {
    all: ads.length,
    favorites: ads.filter((a) => a.is_favorite).length,
    active: ads.filter((a) => a.is_active).length,
    ended: ads.filter((a) => !a.is_active).length,
  };
}

export interface AdQuery { search: string; filter: AdFilter; tag: string | null; sort: AdSort }

/** Aplica buscador, filtro, etiqueta y orden. El buscador mira marca, texto, título, etiquetas y el ID. */
export function selectAds<T extends AdLike>(ads: T[], q: AdQuery, now = new Date()): T[] {
  const needle = q.search.trim().toLowerCase();
  const list = ads.filter((a) => {
    if (q.filter === "favorites" && !a.is_favorite) return false;
    if (q.filter === "active" && !a.is_active) return false;
    if (q.filter === "ended" && a.is_active) return false;
    if (q.tag && !a.tags.includes(q.tag)) return false;
    if (!needle) return true;
    return [a.page_name, a.body, a.headline, a.ad_library_id, ...a.tags].some((s) => s.toLowerCase().includes(needle));
  });
  if (q.sort === "longest") {
    // Sin fecha de inicio van al final; a igualdad de días, el más reciente primero.
    return [...list].sort((a, b) => (daysRunning(b, now) ?? -1) - (daysRunning(a, now) ?? -1) || b.created_at.localeCompare(a.created_at));
  }
  return [...list].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** Iniciales para el avatar de la marca («Gray Brothers Tree Service» → «GB»). */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  return (words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[1][0]).toUpperCase();
}

/** Dominio legible de un destino («https://www.example.com/oferta?x=1» → «example.com»). Los links de salida de Facebook (l.facebook.com) se dejan tal cual. */
export function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

/** «hace 5 min», «hace 3 h», «hace 2 d»: para «última vez usada» de una llave. */
export function relativeTime(iso: string, now = new Date()): string {
  const seconds = (now.getTime() - new Date(iso).getTime()) / 1000;
  if (!Number.isFinite(seconds) || seconds < 60) return "hace un momento";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  return `hace ${Math.floor(hours / 24)} d`;
}
