// Zona horaria de un negocio de EE. UU. a partir de lo que escribió en «Onboarding Acros»: Estado, ZIP y, en los envíos viejos que no
// pedían dirección, el texto de «Zona que atiende». Si no hay certeza devuelve null: la zona se elige a mano, nunca se adivina.

const EAST = "America/New_York";
const CENTRAL = "America/Chicago";
const MOUNTAIN = "America/Denver";
const PACIFIC = "America/Los_Angeles";

export const US_TIMEZONES = [
  { value: EAST,                  label: "Este (Nueva York, Florida)" },
  { value: CENTRAL,               label: "Centro (Texas, Illinois)" },
  { value: MOUNTAIN,              label: "Montaña (Colorado, Utah)" },
  { value: "America/Phoenix",     label: "Arizona" },
  { value: PACIFIC,               label: "Pacífico (California)" },
  { value: "America/Anchorage",   label: "Alaska" },
  { value: "Pacific/Honolulu",    label: "Hawái" },
  { value: "America/Puerto_Rico", label: "Puerto Rico" },
];

/** código: [zona principal, rangos de los 3 primeros dígitos del ZIP, nombres (inglés, español y abreviaturas), ¿tiene dos zonas?] */
type State = [timezone: string, zips: [number, number][], names: string[], split?: true];

const STATES: Record<string, State> = {
  AL: [CENTRAL, [[350, 369]], ["alabama"]],
  AK: ["America/Anchorage", [[995, 999]], ["alaska"]],
  AZ: ["America/Phoenix", [[850, 865]], ["arizona"]],
  AR: [CENTRAL, [[716, 729]], ["arkansas"]],
  CA: [PACIFIC, [[900, 961]], ["california", "calif"]],
  CO: [MOUNTAIN, [[800, 816]], ["colorado"]],
  CT: [EAST, [[60, 69]], ["connecticut"]],
  DE: [EAST, [[197, 199]], ["delaware"]],
  DC: [EAST, [[200, 200], [202, 205], [569, 569]], ["district of columbia", "washington dc"]],
  FL: [EAST, [[320, 339], [341, 349]], ["florida"], true],
  GA: [EAST, [[300, 319], [398, 399]], ["georgia"]],
  HI: ["Pacific/Honolulu", [[967, 968]], ["hawaii", "hawai"]],
  ID: [MOUNTAIN, [[832, 838]], ["idaho"], true],
  IL: [CENTRAL, [[600, 629]], ["illinois"]],
  IN: [EAST, [[460, 479]], ["indiana"], true],
  IA: [CENTRAL, [[500, 528]], ["iowa"]],
  KS: [CENTRAL, [[660, 679]], ["kansas"], true],
  KY: [EAST, [[400, 427]], ["kentucky"], true],
  LA: [CENTRAL, [[700, 714]], ["louisiana", "luisiana"]],
  ME: [EAST, [[39, 49]], ["maine"]],
  MD: [EAST, [[206, 219]], ["maryland"]],
  MA: [EAST, [[10, 27], [55, 55]], ["massachusetts", "massachussetts", "massachusets", "mass"]],
  MI: [EAST, [[480, 499]], ["michigan"], true],
  MN: [CENTRAL, [[550, 567]], ["minnesota"]],
  MS: [CENTRAL, [[386, 397]], ["mississippi", "misisipi"]],
  MO: [CENTRAL, [[630, 658]], ["missouri", "misuri"]],
  MT: [MOUNTAIN, [[590, 599]], ["montana"]],
  NE: [CENTRAL, [[680, 693]], ["nebraska"], true],
  NV: [PACIFIC, [[889, 898]], ["nevada"]],
  NH: [EAST, [[30, 38]], ["new hampshire", "nuevo hampshire"]],
  NJ: [EAST, [[70, 89]], ["new jersey", "nueva jersey"]],
  NM: [MOUNTAIN, [[870, 884]], ["new mexico", "nuevo mexico"]],
  NY: [EAST, [[5, 5], [100, 149]], ["new york", "nueva york"]],
  NC: [EAST, [[270, 289]], ["north carolina", "carolina del norte"]],
  ND: [CENTRAL, [[580, 588]], ["north dakota", "dakota del norte"], true],
  OH: [EAST, [[430, 459]], ["ohio"]],
  OK: [CENTRAL, [[730, 732], [734, 749]], ["oklahoma"]],
  OR: [PACIFIC, [[970, 979]], ["oregon"], true],
  PA: [EAST, [[150, 196]], ["pennsylvania", "pensilvania"]],
  RI: [EAST, [[28, 29]], ["rhode island"]],
  SC: [EAST, [[290, 299]], ["south carolina", "carolina del sur"]],
  SD: [CENTRAL, [[570, 577]], ["south dakota", "dakota del sur"], true],
  TN: [CENTRAL, [[370, 385]], ["tennessee", "tennesse"], true],
  TX: [CENTRAL, [[733, 733], [750, 799], [885, 885]], ["texas", "tejas"], true],
  UT: [MOUNTAIN, [[840, 847]], ["utah"]],
  VT: [EAST, [[50, 54], [56, 59]], ["vermont"]],
  VA: [EAST, [[201, 201], [220, 246]], ["virginia"]],
  WA: [PACIFIC, [[980, 994]], ["washington"]],
  WV: [EAST, [[247, 268]], ["west virginia", "virginia occidental"]],
  WI: [CENTRAL, [[530, 549]], ["wisconsin"]],
  WY: [MOUNTAIN, [[820, 831]], ["wyoming"]],
  PR: ["America/Puerto_Rico", [[6, 7], [9, 9]], ["puerto rico"]],
};

/** Zonas del estado que no usan la principal, por los 3 primeros dígitos del ZIP. */
const ZIP_EXCEPTIONS: [prefixes: number[], timezone: string][] = [
  [[324, 325], CENTRAL],                         // noroeste de Florida
  [[798, 799, 885], MOUNTAIN],                   // El Paso
  [[373, 374, 376, 377, 378, 379], EAST],        // este de Tennessee
  [[420, 421, 422, 423, 424], CENTRAL],          // oeste de Kentucky
  [[463, 464, 476, 477], CENTRAL],               // Gary y Evansville
  [[835, 838], PACIFIC],                         // norte de Idaho
  [[979], MOUNTAIN],                             // este de Oregon
  [[693], MOUNTAIN],                             // oeste de Nebraska
  [[577], MOUNTAIN],                             // oeste de Dakota del Sur
  [[586], MOUNTAIN],                             // suroeste de Dakota del Norte
];

// De más largo a más corto: «west virginia» antes que «virginia», «washington dc» antes que «washington».
const NAMES = Object.entries(STATES)
  .flatMap(([code, [, , names]]) => names.map((name) => ({ code, name })))
  .sort((a, b) => b.name.length - a.name.length);

const text = (v: unknown): string => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");

/** Minúsculas, sin tildes ni signos ni números («N.Y. 10001» → «ny»). */
const normalize = (v: string): string =>
  v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\./g, "").replace(/[^a-z]+/g, " ").trim();

const statesByName = (value: string): string[] => {
  let rest = ` ${normalize(value)} `;
  const found: string[] = [];
  for (const { code, name } of NAMES) {
    if (!rest.includes(` ${name} `)) continue;
    found.push(code);
    rest = rest.split(` ${name} `).join(" | ");
  }
  return found;
};

const stateFromField = (value: string): string | null => {
  const clean = normalize(value);
  const code = clean.toUpperCase();
  if (STATES[code]) return code;
  // «Houston, TX»: dos mayúsculas sueltas después de una coma.
  const afterComma = value.match(/,\s*([A-Z]{2})\b/)?.[1];
  return statesByName(value)[0] ?? (afterComma && STATES[afterComma] ? afterComma : null);
};

const zipPrefix = (value: string): number | null => {
  const zip = value.match(/(?<!\d)\d{5}(?!\d)/)?.[0];
  return zip ? Number(zip.slice(0, 3)) : null;
};

const stateFromZip = (prefix: number): string | null =>
  Object.keys(STATES).find((code) => STATES[code][1].some(([from, to]) => prefix >= from && prefix <= to)) ?? null;

export type UsLocation = { state?: unknown; zip?: unknown; zone?: unknown };

export type TimezoneGuess = {
  timezone: string;
  /** De dónde salió, para mostrarlo: «Estado: California», «ZIP 94804», «Zona que atiende: Massachusetts». */
  reason: string;
  /** El estado tiene dos zonas y no hubo ZIP para saber cuál: conviene confirmarla. */
  unsure: boolean;
};

const stateName = (code: string): string =>
  STATES[code][2][0].replace(/(^| )(?!of\b)\w/g, (c) => c.toUpperCase());

export function guessUsTimezone(location: UsLocation | null | undefined): TimezoneGuess | null {
  if (!location) return null;
  const state = text(location.state);
  const prefix = zipPrefix(text(location.zip)) ?? zipPrefix(state);
  const zipState = prefix === null ? null : stateFromZip(prefix);
  const fieldState = stateFromField(state);

  // El Estado escrito manda; el ZIP solo afina si es de ese mismo estado (un ZIP mal tipeado no cambia de estado).
  const code = fieldState ?? zipState;
  if (code) {
    const zipAgrees = zipState === code;
    const exception = zipAgrees ? ZIP_EXCEPTIONS.find(([prefixes]) => prefixes.includes(prefix!))?.[1] : undefined;
    return {
      timezone: exception ?? STATES[code][0],
      reason: fieldState ? `Estado: ${stateName(code)}` : `ZIP: ${stateName(code)}`,
      unsure: !!STATES[code][3] && !zipAgrees,
    };
  }

  // Sin dirección: los estados que nombra en «Zona que atiende», solo si todos caen en la misma zona.
  const zone = text(location.zone);
  const codes = [...new Set([
    ...statesByName(zone),
    ...[...zone.matchAll(/,\s*([A-Z]{2})\b/g)].map((m) => m[1]).filter((c) => !!STATES[c]),
  ])];
  if (!codes.length || new Set(codes.map((c) => STATES[c][0])).size !== 1) return null;
  return {
    timezone: STATES[codes[0]][0],
    reason: `Zona que atiende: ${codes.map(stateName).join(", ")}`,
    unsure: codes.some((c) => !!STATES[c][3]),
  };
}
