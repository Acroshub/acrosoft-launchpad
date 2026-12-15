/** Cuentas publicitarias de un cliente SaaS (links a Facebook Ads / Google Ads). */
export type AdPlatform = "facebook" | "google";

export const AD_PLATFORMS: { id: AdPlatform; label: string }[] = [
  { id: "facebook", label: "Facebook Ads" },
  { id: "google", label: "Google Ads" },
];

export const adPlatformLabel = (platform: string): string => AD_PLATFORMS.find((p) => p.id === platform)?.label ?? platform;

/**
 * Deja el link listo para guardar: sin espacios, con https:// si lo pegaron sin él. Devuelve null si no parece un link
 * (sin punto en el dominio, con otro protocolo o con espacios en medio).
 */
export function normalizeAdUrl(raw: string): string | null {
  const text = raw.trim();
  if (!text || /\s/.test(text)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".")) return null;
    // «mailto:a@b.com» o «usuario:clave@sitio.com» no son links de cuentas: el @ antes de la primera «/» delata un correo o credenciales.
    if (withScheme.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").split(/[/?#]/)[0].includes("@")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Texto corto para mostrar el link: sin https:// ni www. */
export const shortAdUrl = (url: string): string => url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
