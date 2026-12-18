// Zona horaria de un contacto, para ver qué hora es donde está y programarle recordatorios en su hora.
//
// Orden: 1) la que se eligió a mano en su ficha (crm_contacts.timezone); 2) la ubicación que escribió en sus formularios
// (campos Ciudad / Estado / ZIP / País / Ubicación, también los del «Onboarding Acros» de otra ficha con su mismo teléfono);
// 3) el prefijo de país de su teléfono, solo en países con una sola zona. Si no hay certeza, null: nunca se inventa.

import { guessUsTimezone } from "./usTimezone";
import { findOnboardingSource, type OnboardingContact } from "./onboardingDoc";
import { wallClockToUtcMs } from "./slotTime";

export type ContactTimezone = {
  timezone: string;
  /** El lugar del que salió, para mostrarlo («Jupiter Florida 33458», «Teléfono +591»). Vacío si se eligió a mano. */
  place: string;
  source: "manual" | "form" | "phone";
  /** País o estado con más de una zona y sin dato para saber cuál: conviene confirmarla. */
  unsure: boolean;
};

type TzContact = OnboardingContact & { timezone?: string | null };
type FormLike = { id: string; fields: unknown };

// ─── Zonas válidas ────────────────────────────────────────────────────────────
export const isValidTimezone = (tz: unknown): tz is string => {
  if (typeof tz !== "string" || !tz) return false;
  try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; }
};

export const browserTimezone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

// ─── Texto ────────────────────────────────────────────────────────────────────
/** Minúsculas, sin tildes, solo letras y espacios («Bogotá, D.C.» → «bogota dc»). */
const norm = (v: string): string =>
  v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\./g, "").replace(/[^a-z]+/g, " ").trim();

const hasWord = (haystack: string, word: string) => ` ${haystack} `.includes(` ${word} `);

const text = (v: unknown): string => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");

// ─── Países ───────────────────────────────────────────────────────────────────
/** [nombres, zona principal, ¿tiene varias zonas?]. Estados Unidos va aparte (sus zonas salen del estado o la ciudad). */
const COUNTRIES: [names: string[], timezone: string, multi?: true][] = [
  [["bolivia"], "America/La_Paz"],
  [["colombia"], "America/Bogota"],
  [["peru"], "America/Lima"],
  [["ecuador"], "America/Guayaquil"],
  [["venezuela"], "America/Caracas"],
  [["argentina"], "America/Argentina/Buenos_Aires"],
  [["chile"], "America/Santiago"],
  [["uruguay"], "America/Montevideo"],
  [["paraguay"], "America/Asuncion"],
  [["brasil", "brazil"], "America/Sao_Paulo", true],
  [["mexico", "mejico"], "America/Mexico_City", true],
  [["guatemala"], "America/Guatemala"],
  [["el salvador"], "America/El_Salvador"],
  [["honduras"], "America/Tegucigalpa"],
  [["nicaragua"], "America/Managua"],
  [["costa rica"], "America/Costa_Rica"],
  [["panama"], "America/Panama"],
  [["cuba"], "America/Havana"],
  [["republica dominicana", "dominican republic", "rep dominicana"], "America/Santo_Domingo"],
  [["puerto rico"], "America/Puerto_Rico"],
  [["canada"], "America/Toronto", true],
  [["espana", "spain"], "Europe/Madrid"],
  [["portugal"], "Europe/Lisbon"],
  [["reino unido", "united kingdom", "uk", "inglaterra", "england"], "Europe/London"],
  [["francia", "france"], "Europe/Paris"],
  [["alemania", "germany"], "Europe/Berlin"],
  [["italia", "italy"], "Europe/Rome"],
];
const US_NAMES = ["usa", "us", "eeuu", "ee uu", "estados unidos", "united states", "united states of america"];

// Lugares de EE. UU. que contienen el nombre de un país: se quitan antes de buscar países.
const US_LOOKALIKES = ["new mexico", "nuevo mexico", "panama city", "mexico beach"];

const countryIn = (value: string): { timezone: string; multi: boolean; us: boolean } | null => {
  let t = norm(value);
  if (!t) return null;
  for (const l of US_LOOKALIKES) t = ` ${t} `.split(` ${l} `).join(" | ").trim();
  for (const [names, timezone, multi] of COUNTRIES) {
    if (names.some((n) => hasWord(t, n))) return { timezone, multi: !!multi, us: false };
  }
  return US_NAMES.some((n) => hasWord(t, n)) ? { timezone: "", multi: true, us: true } : null;
};

// ─── Ciudades sin estado ni país («Phoenix», «Cochabamba») ───────────────────
// Solo nombres que no se repiten en otra zona (nada de Portland, Richmond, San José o Santa Cruz).
const E = "America/New_York", C = "America/Chicago", M = "America/Denver", P = "America/Los_Angeles";
const CITY_GROUPS: [timezone: string, names: string[]][] = [
  [E, ["new york", "nyc", "brooklyn", "queens", "bronx", "manhattan", "staten island", "philadelphia", "boston", "miami", "orlando", "tampa",
       "jacksonville", "fort lauderdale", "west palm beach", "boca raton", "delray beach", "jupiter", "hialeah", "st petersburg",
       "saint petersburg", "tallahassee", "sarasota", "fort myers", "cape coral", "kissimmee", "port st lucie", "daytona beach", "atlanta",
       "savannah", "charlotte", "raleigh", "durham", "greensboro", "winston salem", "asheville", "charleston", "taylors", "virginia beach",
       "norfolk", "baltimore", "pittsburgh", "cleveland", "cincinnati", "columbus", "toledo", "akron", "dayton", "pickerington", "detroit",
       "grand rapids", "lansing", "ann arbor", "indianapolis", "louisville", "knoxville", "chattanooga", "buffalo", "newark",
       "jersey city", "providence", "hartford", "new haven", "stamford", "worcester", "toronto", "montreal"]],
  [C, ["chicago", "houston", "dallas", "san antonio", "austin", "fort worth", "plano", "irving", "garland", "mckinney", "frisco",
       "corpus christi", "laredo", "lubbock", "waco", "killeen", "brownsville", "mcallen", "beaumont", "amarillo", "nashville", "memphis",
       "new orleans", "baton rouge", "shreveport", "oklahoma city", "tulsa", "kansas city", "wichita", "omaha", "minneapolis",
       "saint paul", "st paul", "milwaukee", "des moines", "st louis", "saint louis", "little rock", "montgomery", "huntsville",
       "pensacola", "panama city", "fargo", "sioux falls", "winnipeg"]],
  [M, ["denver", "colorado springs", "boulder", "fort collins", "albuquerque", "salt lake city", "el paso", "boise", "billings",
       "cheyenne", "calgary", "edmonton"]],
  ["America/Phoenix", ["phoenix", "tucson", "mesa", "scottsdale", "chandler", "tempe", "gilbert"]],
  [P, ["los angeles", "san diego", "san francisco", "oakland", "sacramento", "fresno", "long beach", "bakersfield", "anaheim",
       "santa ana", "riverside", "irvine", "escondido", "san bernardino", "stockton", "modesto", "chula vista", "oceanside", "seattle",
       "tacoma", "spokane", "las vegas", "reno", "vancouver"]],
  ["America/Anchorage", ["anchorage"]],
  ["Pacific/Honolulu", ["honolulu"]],
  ["America/La_Paz", ["el alto", "cochabamba", "santa cruz de la sierra", "sucre", "tarija", "oruro", "potosi"]],
  ["America/Bogota", ["bogota", "medellin", "barranquilla", "bucaramanga"]],
  ["America/Lima", ["lima", "arequipa"]],
  ["America/Guayaquil", ["quito", "guayaquil"]],
  ["America/Caracas", ["caracas", "maracaibo"]],
  ["America/Santiago", ["santiago de chile"]],
  ["America/Argentina/Buenos_Aires", ["buenos aires", "mendoza"]],
  ["America/Montevideo", ["montevideo"]],
  ["America/Asuncion", ["asuncion"]],
  ["America/Mexico_City", ["ciudad de mexico", "cdmx", "monterrey", "puebla"]],
  ["America/Tijuana", ["tijuana"]],
  ["America/Cancun", ["cancun"]],
  ["America/El_Salvador", ["san salvador"]],
  ["America/Tegucigalpa", ["tegucigalpa", "san pedro sula"]],
  ["America/Managua", ["managua"]],
  ["America/Santo_Domingo", ["santo domingo"]],
  ["America/Havana", ["la habana", "havana"]],
  ["Europe/Madrid", ["madrid", "barcelona", "sevilla"]],
];
// De más largo a más corto: «santa cruz de la sierra» antes que cualquier nombre que contenga.
const CITIES = CITY_GROUPS.flatMap(([timezone, names]) => names.map((name) => ({ name, timezone })))
  .sort((a, b) => b.name.length - a.name.length);

const cityIn = (value: string): string | null => {
  const t = norm(value);
  return t ? CITIES.find((c) => hasWord(t, c.name))?.timezone ?? null : null;
};

// ─── Ubicación escrita en los formularios ─────────────────────────────────────
type Kind = "country" | "zip" | "state" | "city" | "zone" | "location";

const KIND_PATTERNS: [Kind, RegExp][] = [
  ["country", /\b(pais|country)\b/],
  ["zip", /\b(zip|postal)\b/],
  ["state", /\b(estado|state|provincia|departamento)\b/],
  ["city", /\b(ciudad|city|localidad|municipio)\b/],
  ["zone", /\b(zona|service area)\b/],
  ["location", /\b(ubicacion|location|direccion|address)\b/],
];
// Ids fijos de los formularios propios, por si el formulario ya no está en la lista (o es de otra cuenta).
const KNOWN_IDS: Record<string, Kind> = {
  "field_city": "city", "field_state": "state", "field_zip": "zip", "field_country": "country", "field_location": "location",
  "ob-city": "city", "ob-state": "state", "ob-zip": "zip", "ob-zone": "zone",
};

/** Qué dato de ubicación pide un campo, por su etiqueta. «Ciudad, Estado y ZIP Code» pide varios: es una ubicación completa. */
export const locationKind = (label: string): Kind | null => {
  const l = norm(label);
  // «Estado del pedido», «Estado civil»: no son ubicaciones.
  if (/\bestado (civil|del|de la|de su)\b/.test(l)) return null;
  const kinds = KIND_PATTERNS.filter(([, re]) => re.test(l)).map(([k]) => k);
  if (kinds.length === 0) return null;
  return kinds.length > 1 && kinds[0] !== "zone" ? "location" : kinds[0];
};

type Location = Partial<Record<Kind, string>>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const add = (loc: Location, kind: Kind, value: unknown) => {
  const v = text(value);
  // Respuestas largas no son una ubicación (salvo la zona que atiende, que se escribe como texto libre).
  if (!v || (v.length > 120 && kind !== "zone")) return;
  if (!loc[kind]?.includes(v)) loc[kind] = loc[kind] ? `${loc[kind]} , ${v}` : v;
};

/** Ubicación que escribió el contacto en sus formularios y en los campos sueltos (importados). */
export const contactLocation = (contact: { custom_fields: unknown }, forms: FormLike[]): Location => {
  const loc: Location = {};
  const all = (contact.custom_fields ?? {}) as Record<string, unknown>;
  for (const [key, value] of Object.entries(all)) {
    if (key.startsWith("_")) continue;
    if (UUID_RE.test(key) && value && typeof value === "object" && !Array.isArray(value)) {
      const defs = (forms.find((f) => f.id === key)?.fields ?? []) as { id?: string; label?: string }[];
      for (const [fieldId, answer] of Object.entries(value as Record<string, unknown>)) {
        const label = defs.find((d) => d?.id === fieldId)?.label;
        const kind = (label ? locationKind(label) : null) ?? KNOWN_IDS[fieldId] ?? null;
        if (kind) add(loc, kind, answer);
      }
    } else if (!UUID_RE.test(key)) {
      const kind = locationKind(key.replace(/_/g, " "));
      if (kind) add(loc, kind, value);
    }
  }
  return loc;
};

const isEmptyLocation = (loc: Location) => Object.values(loc).every((v) => !v);

/** Texto del lugar para mostrarlo: ciudad, estado, ZIP y país (o la ubicación completa), sin repetir. */
const placeOf = (loc: Location): string => {
  const parts = [loc.location, loc.city, loc.state, loc.zip, loc.country].filter(Boolean) as string[];
  const out: string[] = [];
  for (const p of parts.flatMap((x) => x.split(" , "))) {
    const clean = p.trim();
    const key = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    if (clean && !out.some((o) => key(o).includes(key(clean)))) out.push(clean);
  }
  return out.join(", ") || (loc.zone ?? "").slice(0, 60);
};

export const timezoneFromLocation = (loc: Location): { timezone: string; unsure: boolean } | null => {
  if (isEmptyLocation(loc)) return null;
  const written = [loc.location, loc.city, loc.state].filter(Boolean).join(" , ");

  // 1) País fuera de EE. UU.: en el campo País o escrito en la ubicación.
  const country = countryIn(loc.country ?? "") ?? countryIn(written);
  if (country && !country.us) {
    if (!country.multi) return { timezone: country.timezone, unsure: false };
    const city = cityIn(written);
    return city ? { timezone: city, unsure: false } : { timezone: country.timezone, unsure: true };
  }

  // 2) EE. UU.: estado o ZIP (el Estado escrito manda; si no hay, el de la ubicación completa o de la ciudad).
  const zip = loc.zip ?? loc.location;
  for (const state of [loc.state, loc.location, loc.city]) {
    if (!state) continue;
    const g = guessUsTimezone({ state, zip });
    if (g) {
      // Estado con dos zonas y sin ZIP: la ciudad puede decidir («Pensacola, Florida»).
      const city = g.unsure ? cityIn(written) : null;
      return city ? { timezone: city, unsure: false } : { timezone: g.timezone, unsure: g.unsure };
    }
  }
  if (loc.zip) {
    const g = guessUsTimezone({ zip: loc.zip });
    if (g) return { timezone: g.timezone, unsure: g.unsure };
  }

  // 3) Solo la ciudad.
  const city = cityIn(written);
  if (city) return { timezone: city, unsure: false };

  // 4) La zona que atiende (envíos viejos del onboarding).
  const zone = loc.zone ? guessUsTimezone({ zone: loc.zone }) : null;
  return zone ? { timezone: zone.timezone, unsure: zone.unsure } : null;
};

// ─── Teléfono ─────────────────────────────────────────────────────────────────
// Solo países con una sola zona: +1 (EE. UU./Canadá), +52 (México) y +55 (Brasil) tienen varias y no se deducen.
const PHONE_PREFIXES: [prefix: string, timezone: string][] = [
  ["1809", "America/Santo_Domingo"], ["1829", "America/Santo_Domingo"], ["1849", "America/Santo_Domingo"],
  ["591", "America/La_Paz"], ["593", "America/Guayaquil"], ["595", "America/Asuncion"], ["598", "America/Montevideo"],
  ["502", "America/Guatemala"], ["503", "America/El_Salvador"], ["504", "America/Tegucigalpa"], ["505", "America/Managua"],
  ["506", "America/Costa_Rica"], ["507", "America/Panama"],
  ["57", "America/Bogota"], ["51", "America/Lima"], ["58", "America/Caracas"], ["54", "America/Argentina/Buenos_Aires"],
  ["56", "America/Santiago"], ["53", "America/Havana"], ["34", "Europe/Madrid"],
];

export const timezoneFromPhone = (phone: string | null | undefined): { timezone: string; prefix: string } | null => {
  const raw = (phone ?? "").trim();
  const digits = raw.replace(/\D/g, "");
  // Sin «+» ni código de país (10 dígitos o menos) el número puede ser local de cualquier lado: no se deduce.
  if (!raw.startsWith("+") && digits.length < 11) return null;
  const hit = PHONE_PREFIXES.find(([p]) => digits.startsWith(p));
  return hit ? { timezone: hit[1], prefix: hit[0] } : null;
};

// ─── Todo junto ───────────────────────────────────────────────────────────────
export const contactTimezone = <T extends TzContact>(contact: T, forms: FormLike[], contacts: T[] = []): ContactTimezone | null => {
  if (isValidTimezone(contact.timezone)) return { timezone: contact.timezone, place: "", source: "manual", unsure: false };

  let loc = contactLocation(contact, forms);
  // El onboarding suele quedar en otra ficha con el mismo teléfono (ver findOnboardingSource).
  if (isEmptyLocation(loc)) {
    const source = findOnboardingSource(contact, contacts);
    if (source && source.id !== contact.id) loc = contactLocation(source, forms);
  }
  const fromForm = timezoneFromLocation(loc);
  if (fromForm && isValidTimezone(fromForm.timezone)) return { ...fromForm, place: placeOf(loc), source: "form" };

  const fromPhone = timezoneFromPhone(contact.phone);
  return fromPhone ? { timezone: fromPhone.timezone, place: `Teléfono +${fromPhone.prefix}`, source: "phone", unsure: false } : null;
};

// ─── Horas en otra zona ───────────────────────────────────────────────────────
const pad = (n: number) => String(n).padStart(2, "0");

/** Fecha y hora de pared en `tz`, en el formato de <input type="datetime-local"> («2026-12-18T09:30»). */
export const toWallClock = (date: Date, tz: string): string => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${pad(Number(get("hour")) % 24)}:${get("minute")}`;
};

/** Instante exacto de una hora de pared («2026-12-18T09:30») escrita en `tz`. null si el texto no es una fecha. */
export const fromWallClock = (wall: string, tz: string): Date | null => {
  const m = wall.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  return new Date(wallClockToUtcMs(y, mo, d, h, mi, tz));
};

/** Minutos que `tz` va adelantada respecto a `base` en este momento (negativo = atrasada). */
export const offsetDiffMinutes = (tz: string, base: string, at = new Date()): number => {
  const asUtc = (zone: string) => {
    const [date, time] = toWallClock(at, zone).split("T");
    const [y, mo, d] = date.split("-").map(Number);
    const [h, mi] = time.split(":").map(Number);
    return Date.UTC(y, mo - 1, d, h, mi);
  };
  return Math.round((asUtc(tz) - asUtc(base)) / 60_000);
};

/** «Misma hora que tú», «2 h más que tú», «1 h 30 min menos que tú». */
export const describeOffset = (minutes: number): string => {
  if (minutes === 0) return "Misma hora que tú";
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60), m = abs % 60;
  const amount = [h ? `${h} h` : "", m ? `${m} min` : ""].filter(Boolean).join(" ");
  return `${amount} ${minutes > 0 ? "más" : "menos"} que tú`;
};

const FRIENDLY: Record<string, string> = {
  "America/New_York": "Este de EE. UU.", "America/Chicago": "Centro de EE. UU.", "America/Denver": "Montaña de EE. UU.",
  "America/Phoenix": "Arizona", "America/Los_Angeles": "Pacífico de EE. UU.", "America/Anchorage": "Alaska",
  "Pacific/Honolulu": "Hawái", "America/Puerto_Rico": "Puerto Rico", "America/La_Paz": "Bolivia", "America/Bogota": "Colombia",
  "America/Lima": "Perú", "America/Guayaquil": "Ecuador", "America/Caracas": "Venezuela", "America/Argentina/Buenos_Aires": "Argentina",
  "America/Santiago": "Chile", "America/Montevideo": "Uruguay", "America/Asuncion": "Paraguay", "America/Sao_Paulo": "Brasil",
  "America/Mexico_City": "Centro de México", "America/Tijuana": "Tijuana", "America/Cancun": "Cancún", "America/Guatemala": "Guatemala",
  "America/El_Salvador": "El Salvador", "America/Tegucigalpa": "Honduras", "America/Managua": "Nicaragua",
  "America/Costa_Rica": "Costa Rica", "America/Panama": "Panamá", "America/Havana": "Cuba", "America/Santo_Domingo": "Rep. Dominicana",
  "America/Toronto": "Este de Canadá", "Europe/Madrid": "España",
};

/** Nombre corto de una zona: «Este de EE. UU.», «Bolivia»; si no está en la lista, la ciudad del id («Halifax»). */
export const timezoneName = (tz: string): string => FRIENDLY[tz] ?? (tz.split("/").pop() ?? tz).replace(/_/g, " ");

/** Zonas que se ofrecen al elegir a mano: las conocidas primero y luego el resto de América. */
export const PICKABLE_TIMEZONES = Object.keys(FRIENDLY);
