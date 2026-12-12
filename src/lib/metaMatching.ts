// Apoyo del pixel de Meta para la coincidencia avanzada y la Conversions API (ver supabase/functions/_shared/meta-capi.ts y meta-match.ts).
// Todo es a prueba de fallos: si el pixel no está cargado (localhost, bloqueador de anuncios, vista previa) simplemente no hace nada.

import { normalizeMatchData } from "../../supabase/functions/_shared/meta-match";
import type { MatchInput } from "../../supabase/functions/_shared/meta-match";

function cookie(name: string): string {
  try {
    const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
    return m ? decodeURIComponent(m[1]) : "";
  } catch { return ""; }
}

/**
 * Identificadores del navegador que Meta usa para relacionar el evento del servidor con el anuncio: `_fbp` (cookie del pixel) y `_fbc` (cookie del
 * clic en el anuncio; si todavía no existe pero la URL trae `fbclid`, se arma con el formato oficial fb.1.<ms>.<fbclid>).
 */
export function getMetaBrowserIds(): { fbp: string; fbc: string } {
  const fbp = cookie("_fbp");
  let fbc = cookie("_fbc");
  if (!fbc) {
    try {
      const id = new URLSearchParams(window.location.search).get("fbclid");
      if (id && /^[\w-]{1,200}$/.test(id)) fbc = `fb.1.${Date.now()}.${id}`;
    } catch { /* sin URL */ }
  }
  return { fbp, fbc };
}

/**
 * Coincidencia avanzada manual: vuelve a llamar `init` del pixel con los datos de la persona (el pixel los hashea antes de enviarlos). Se llama justo
 * antes del Lead, cuando ya se tienen. Devuelve los campos mandados (solo para pruebas).
 */
export function setMetaAdvancedMatching(pixelId: string, input: MatchInput): Record<string, string> {
  const data = normalizeMatchData(input) as Record<string, string>;
  try {
    const fbq = (window as unknown as { fbq?: (...a: unknown[]) => void }).fbq;
    if (typeof fbq === "function" && Object.keys(data).length > 0) fbq("init", pixelId, data);
  } catch { /* no crítico */ }
  return data;
}
