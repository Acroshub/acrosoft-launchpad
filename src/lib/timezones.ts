// Zonas horarias que se pueden elegir en la app: solo las de América (America/…).
// Quien configura un calendario y quien agenda están en América; el resto de la lista de
// Intl (Europa, Asia, África…) solo estorbaba.

// Para navegadores sin Intl.supportedValuesOf (Safari anterior a 15.4)
const FALLBACK = [
  "America/Argentina/Buenos_Aires", "America/Asuncion", "America/Bogota", "America/Caracas",
  "America/Chicago", "America/Costa_Rica", "America/Denver", "America/El_Salvador",
  "America/Guatemala", "America/Guayaquil", "America/Havana", "America/La_Paz", "America/Lima",
  "America/Los_Angeles", "America/Managua", "America/Mexico_City", "America/Montevideo",
  "America/New_York", "America/Panama", "America/Phoenix", "America/Puerto_Rico",
  "America/Santiago", "America/Santo_Domingo", "America/Sao_Paulo", "America/Tegucigalpa",
  "America/Toronto", "America/Vancouver",
];

export const AMERICA_TIMEZONES: string[] = (() => {
  const all = (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.("timeZone");
  const america = (all ?? FALLBACK).filter((tz) => tz.startsWith("America/"));
  return america.length ? america : FALLBACK;
})();

/**
 * Zonas para un selector. Si el valor actual no es de América (un dato guardado antes, o el
 * navegador de alguien que agenda desde otro continente) se agrega solo ese valor, para que
 * la pantalla no muestre una hora distinta a la real ni cambie el dato en silencio.
 */
export const americaTimezones = (current?: string | null): string[] =>
  current && !AMERICA_TIMEZONES.includes(current) ? [current, ...AMERICA_TIMEZONES] : AMERICA_TIMEZONES;

/** La zona del navegador si es de América; si no, la de respaldo. */
export const browserAmericaTimezone = (fallback = "America/New_York"): string => {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return AMERICA_TIMEZONES.includes(tz) ? tz : fallback;
};

export const timezoneLabel = (tz: string) => tz.replace(/_/g, " ");
