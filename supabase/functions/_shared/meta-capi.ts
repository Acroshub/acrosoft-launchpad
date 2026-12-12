/**
 * Conversions API de Meta (eventos desde el servidor) para las landings. Complementa al pixel del navegador: llega aunque haya bloqueador de anuncios
 * o restricciones de iOS, y Meta deduplica con el mismo `event_id` que mandó el navegador.
 * Todo lo que no es de red es puro para poder probarlo con `deno test`.
 */
import { normalizeMatchData } from "./meta-match.ts";
import type { MatchInput } from "./meta-match.ts";

export const CAPI_GRAPH_VERSION = "v21.0";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** fbp: fb.1.<ms>.<número>   fbc: fb.1.<ms>.<fbclid>. Se validan porque las manda un navegador anónimo y viajan tal cual a Meta. */
const FBP_RE = /^fb\.\d\.\d{10,15}\.\d{1,20}$/;
const FBC_RE = /^fb\.\d\.\d{10,15}\.[\w-]{1,200}$/;

/** Lo que manda el navegador para poder deduplicar y relacionar el evento. */
export interface BrowserTracking {
  /** El MISMO id con el que el navegador mandó el evento: sin él no se manda nada (se contaría doble). */
  eventId: string;
  fbp: string;
  fbc: string;
  sourceUrl: string;
}

/** `tracking` del cuerpo de la petición; null si falta o no trae un event_id válido (páginas abiertas con la versión anterior). */
export function parseTracking(body: unknown): BrowserTracking | null {
  const t = (body && typeof body === "object" ? (body as Record<string, unknown>).tracking : undefined);
  if (!t || typeof t !== "object") return null;
  const r = t as Record<string, unknown>;
  if (typeof r.event_id !== "string" || !UUID_RE.test(r.event_id)) return null;
  const fbp = typeof r.fbp === "string" && FBP_RE.test(r.fbp) ? r.fbp : "";
  const fbc = typeof r.fbc === "string" && FBC_RE.test(r.fbc) ? r.fbc : "";
  let sourceUrl = "";
  if (typeof r.url === "string" && r.url.length <= 500) {
    try { const u = new URL(r.url); if (u.protocol === "https:" || u.protocol === "http:") sourceUrl = u.origin + u.pathname; } catch { /* sin url válida */ }
  }
  return { eventId: r.event_id.toLowerCase(), fbp, fbc, sourceUrl };
}

export async function sha256Hex(value: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface UserDataInput extends MatchInput {
  ip: string;
  userAgent: string;
  fbp: string;
  fbc: string;
}

/** `user_data` de la Conversions API: datos personales hasheados (SHA-256); IP, user agent, fbp y fbc van en claro, como pide Meta. */
export async function buildUserData(i: UserDataInput): Promise<Record<string, unknown>> {
  const m = normalizeMatchData(i);
  const out: Record<string, unknown> = {};
  for (const k of ["em", "ph", "fn", "ln", "ct", "st", "zp", "country"] as const) {
    const v = m[k];
    if (v) out[k] = [await sha256Hex(v)];
  }
  if (i.ip && i.ip !== "unknown") out.client_ip_address = i.ip;
  if (i.userAgent) out.client_user_agent = i.userAgent;
  if (i.fbp) out.fbp = i.fbp;
  if (i.fbc) out.fbc = i.fbc;
  return out;
}

export interface CapiEventInput {
  pixelId: string;
  accessToken: string;
  eventName: string;
  eventId: string;
  sourceUrl: string;
  userData: Record<string, unknown>;
  customData?: Record<string, unknown>;
  /** Segundos Unix; por defecto, ahora. */
  eventTime?: number;
  /** Para pruebas. */
  fetchImpl?: typeof fetch;
}

/** Cuerpo del POST a /{pixel}/events (sin el token). */
export function buildCapiPayload(i: CapiEventInput): Record<string, unknown> {
  return {
    data: [{
      event_name: i.eventName,
      event_time: i.eventTime ?? Math.floor(Date.now() / 1000),
      event_id: i.eventId,
      action_source: "website",
      ...(i.sourceUrl ? { event_source_url: i.sourceUrl } : {}),
      user_data: i.userData,
      ...(i.customData ? { custom_data: i.customData } : {}),
    }],
  };
}

/** Manda el evento. Nunca lanza: un fallo de Meta no puede perder el pedido. Devuelve true si Meta lo aceptó. Solo se loguean códigos, nunca datos de la persona. */
export async function sendCapiEvent(i: CapiEventInput): Promise<boolean> {
  try {
    const res = await (i.fetchImpl ?? fetch)(`https://graph.facebook.com/${CAPI_GRAPH_VERSION}/${i.pixelId}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...buildCapiPayload(i), access_token: i.accessToken }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      let code = "";
      try { const j = await res.json(); code = `${j?.error?.code ?? ""}/${j?.error?.error_subcode ?? ""}`; } catch { /* sin cuerpo */ }
      console.error(`CAPI ${i.eventName}: Meta respondió ${res.status} (${code})`);
      return false;
    }
    return true;
  } catch (e) {
    console.error(`CAPI ${i.eventName}: no se pudo enviar:`, e instanceof Error ? e.name : "error");
    return false;
  }
}
