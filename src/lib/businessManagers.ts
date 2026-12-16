/**
 * Business Managers (BM) de Meta y sus Ad Accounts: se pega el link y de ahí sale el ID.
 * Una BM tiene varias Ad Accounts; cada Ad Account puede marcarse «en uso».
 */
import { normalizeAdUrl } from "@/lib/adAccounts";

const ID = /^\d{5,20}$/;

const paramId = (url: URL, ...names: string[]): string | null => {
  for (const name of names) {
    const value = url.searchParams.get(name)?.trim().replace(/^act_/i, "");
    if (value && ID.test(value)) return value;
  }
  return null;
};

export type ParsedLink = { id: string; url: string };

/** Link de una BM → su ID (`business_id` del link). Null si no es un link o no trae el ID. */
export function parseBmLink(raw: string): ParsedLink | null {
  const url = normalizeAdUrl(raw);
  if (!url) return null;
  const parsed = new URL(url);
  const id = paramId(parsed, "business_id", "businessId", "biz_id")
    ?? parsed.pathname.match(/\/business(?:es)?\/(\d{5,20})(?:\/|$)/)?.[1];
  return id ? { id, url } : null;
}

/**
 * Link de una Ad Account → su ID: `act=` del Administrador de anuncios, `/settings/ad-accounts/<id>`
 * de la configuración de la BM o `/act_<id>`. No se usa `asset_id` porque a veces es una Página.
 */
export function parseAdAccountLink(raw: string): ParsedLink | null {
  const url = normalizeAdUrl(raw);
  if (!url) return null;
  const parsed = new URL(url);
  const id = paramId(parsed, "act", "ad_account_id", "adAccountId")
    ?? parsed.pathname.match(/\/ad-?accounts?\/(?:act_)?(\d{5,20})(?:\/|$)/i)?.[1]
    ?? parsed.pathname.match(/\/act_(\d{5,20})(?:\/|$)/i)?.[1];
  return id ? { id, url } : null;
}

export type BmAvailability =
  | { kind: "empty" }
  /** Tiene Ad Accounts pero todas están en uso: la BM se sigue mostrando. */
  | { kind: "full"; total: number }
  | { kind: "free"; free: number; total: number };

export function bmAvailability(accounts: { in_use: boolean }[]): BmAvailability {
  const total = accounts.length;
  if (total === 0) return { kind: "empty" };
  const free = accounts.filter((a) => !a.in_use).length;
  return free === 0 ? { kind: "full", total } : { kind: "free", free, total };
}

/** Nombre para mostrar: el que se le puso o, si no, «Ad Account …1234». */
export const adAccountLabel = (a: { name: string; account_id: string }): string =>
  a.name.trim() || `Ad Account …${a.account_id.slice(-4)}`;

// ─── Alta de Ad Accounts: una fila por cuenta (nombre + link) ─────────────────

export type AdAccountDraft = { key: string; name: string; url: string };

let draftCounter = 0;
export const newDraft = (url = ""): AdAccountDraft => ({ key: `d${++draftCounter}`, name: "", url });

export type DraftCheck =
  | { kind: "empty" }
  | { kind: "ok"; id: string; url: string; name: string }
  | { kind: "error"; message: string };

/**
 * Revisa cada fila: vacía (se ignora), con ID reconocido o con error (sin ID, repetida en la lista
 * o ya guardada en `taken`).
 */
export function checkDrafts(drafts: AdAccountDraft[], taken: Set<string> = new Set()): DraftCheck[] {
  const seen = new Set<string>();
  return drafts.map((d): DraftCheck => {
    if (!d.url.trim()) return { kind: "empty" };
    const parsed = parseAdAccountLink(d.url);
    if (!parsed) return { kind: "error", message: "No encuentro el ID de la Ad Account en ese link" };
    if (taken.has(parsed.id)) return { kind: "error", message: "Esta Ad Account ya está guardada" };
    if (seen.has(parsed.id)) return { kind: "error", message: "Está repetida en la lista" };
    seen.add(parsed.id);
    return { kind: "ok", id: parsed.id, url: parsed.url, name: d.name.trim() };
  });
}
