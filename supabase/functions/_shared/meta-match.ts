/**
 * Normalización de los datos de la persona para la «coincidencia avanzada» de Meta (pixel del navegador) y para la Conversions API (servidor).
 * Pura y sin Deno ni DOM: la importan la Edge Function y el front, así los dos lados mandan EXACTAMENTE lo mismo (Meta deduplica y relaciona mejor).
 * Reglas de Meta: minúsculas, sin puntuación, teléfono solo dígitos con código de país, estado de 2 letras, ZIP de 5 dígitos, país de 2 letras.
 * Aquí NO se hashea: el pixel hashea solo lo que recibe en claro y el servidor hashea con SHA-256 (ver meta-capi.ts).
 */

export interface MatchInput {
  name: string;
  /** Con prefijo de país, p. ej. «+1 713 555 0101». */
  whatsapp: string;
  /** Texto libre «Ciudad, Estado y ZIP», p. ej. «Houston, TX 77002». */
  location: string;
  email?: string;
}

/** Cada campo es opcional: solo viaja lo que se pudo sacar con seguridad. */
export interface MatchData {
  fn?: string;
  ln?: string;
  ph?: string;
  em?: string;
  ct?: string;
  st?: string;
  zp?: string;
  country?: string;
}

const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();

/** Ciudad, estado y ZIP de un texto libre. Si algo no se reconoce con claridad se omite (mejor sin dato que con uno equivocado). */
export function parseLocation(text: string): { ct?: string; st?: string; zp?: string } {
  const out: { ct?: string; st?: string; zp?: string } = {};
  const zip = /\b(\d{5})(?:-\d{4})?\b/.exec(text);
  if (zip) out.zp = zip[1];
  const rest = text.replace(/\b\d{5}(?:-\d{4})?\b/, " ").replace(/\s+/g, " ").trim().replace(/[,\s]+$/, "");
  const parts = rest.split(",").map((p) => p.trim()).filter(Boolean);
  let city = "";
  let state = "";
  if (parts.length >= 2) {
    city = parts[0];
    state = /^[A-Za-z]{2}$/.test(parts[parts.length - 1]) ? parts[parts.length - 1] : "";
  } else if (parts.length === 1) {
    // «Houston TX»: el último token de 2 letras es el estado.
    const m = /^(.*\S)\s+([A-Za-z]{2})$/.exec(parts[0]);
    if (m) { city = m[1]; state = m[2]; } else if (/^[A-Za-z]{2}$/.test(parts[0])) state = parts[0]; else city = parts[0];
  }
  const ct = letters(city).replace(/\s/g, "");
  if (ct) out.ct = ct;
  if (state) out.st = state.toLowerCase();
  return out;
}

export function normalizeMatchData(i: MatchInput): MatchData {
  const out: MatchData = {};
  const names = letters(i.name).split(" ").filter(Boolean);
  if (names[0]) out.fn = names[0];
  if (names.length > 1) out.ln = names[names.length - 1];

  const ph = (i.whatsapp ?? "").replace(/\D/g, "");
  if (ph.length >= 8) out.ph = ph;
  // Estados Unidos/Canadá: «1» + 10 dígitos. Para otros prefijos no se adivina el país.
  if (ph.length === 11 && ph.startsWith("1")) out.country = "us";

  const em = (i.email ?? "").trim().toLowerCase();
  if (em && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) out.em = em;

  Object.assign(out, parseLocation(i.location ?? ""));
  return out;
}
