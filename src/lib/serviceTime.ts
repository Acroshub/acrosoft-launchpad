// Tiempo de servicio de un cliente SaaS: desde cuándo lo tiene (crm_saas_access.starts_at) y hasta cuándo (expires_at).
// Fechas «AAAA-MM-DD» sin hora: todo se calcula en días enteros para que el horario de verano o la zona del navegador no muevan un día.

const DAY_MS = 86_400_000;

const parts = (iso: string): [number, number, number] => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return [y, m, d];
};

const toMs = (iso: string): number => {
  const [y, m, d] = parts(iso);
  return Date.UTC(y, m - 1, d);
};

const toIso = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Hoy en la zona del navegador, como «AAAA-MM-DD». */
export const todayIso = (now = new Date()): string =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

/** Días de `a` a `b` (negativo si `b` es anterior). */
export const daysBetween = (a: string, b: string): number => Math.round((toMs(b) - toMs(a)) / DAY_MS);

/** Suma meses de calendario: 31 ene + 1 mes = 28 feb (el último día del mes si el día no existe). */
export const addMonthsIso = (iso: string, months: number): string => {
  const [y, m, d] = parts(iso);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return toIso(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(d, lastDay)));
};

/** Cuántos meses exactos hay entre dos fechas (1 a 60); null si no es una cantidad exacta de meses. */
export const monthsBetween = (start: string, end: string): number | null => {
  for (let n = 1; n <= 60; n++) {
    const candidate = addMonthsIso(start, n);
    if (candidate === end) return n;
    if (candidate > end) return null;
  }
  return null;
};

export type ServiceTime =
  | { state: "open" }                                          // sin fecha de fin
  | { state: "upcoming"; startsIn: number }                    // todavía no empieza
  | { state: "running"; left: number; total: number; fraction: number }
  | { state: "expired"; daysAgo: number };

/**
 * Dónde va el servicio hoy. `fraction` es lo que queda (1 = recién empezó, 0 = se acabó): la barra va bajando.
 * `left` cuenta el día de hoy: «vence hoy» es left = 0 y sigue vigente hasta que acabe el día.
 */
export const serviceTime = (startsAt: string | null | undefined, expiresAt: string | null | undefined, today = todayIso()): ServiceTime => {
  if (!expiresAt) return { state: "open" };
  if (startsAt && startsAt > today) return { state: "upcoming", startsIn: daysBetween(today, startsAt) };
  if (expiresAt < today) return { state: "expired", daysAgo: daysBetween(expiresAt, today) };
  const left = daysBetween(today, expiresAt);
  const total = Math.max(daysBetween(startsAt ?? today, expiresAt), 1);
  return { state: "running", left, total, fraction: Math.min(Math.max(left / total, 0), 1) };
};

/** Cuánta atención pide: la barra y el texto cambian de color. */
export type Urgency = "ok" | "soon" | "urgent";

export const urgency = (t: ServiceTime): Urgency => {
  if (t.state === "expired") return "urgent";
  if (t.state !== "running") return "ok";
  if (t.left <= 7 || t.fraction <= 0.15) return "urgent";
  if (t.left <= 14 || t.fraction <= 0.3) return "soon";
  return "ok";
};

/** Orden de la lista: primero lo vencido y lo que más pronto vence; al final lo que no tiene fin o aún no empieza. */
export const serviceSortKey = (t: ServiceTime): number => {
  switch (t.state) {
    case "expired":  return -1_000_000 - t.daysAgo;
    case "running":  return t.left;
    case "upcoming": return 1_000_000 + t.startsIn;
    case "open":     return 2_000_000;
  }
};

// ─── Textos (los comparten la tarjeta del Inicio y la fila de la ficha) ──────────

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** «18 dic» (con el año si no es el actual). */
export const formatDay = (iso: string): string => {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString("es", { day: "numeric", month: "short", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
};

export const serviceLabel = (t: ServiceTime): string => {
  switch (t.state) {
    case "open":     return "Sin duración";
    case "upcoming": return `Empieza en ${plural(t.startsIn, "día", "días")}`;
    case "expired":  return `Venció hace ${plural(t.daysAgo, "día", "días")}`;
    case "running":  return t.left === 0 ? "Vence hoy" : `Quedan ${plural(t.left, "día", "días")}`;
  }
};

/** «15 dic → 15 mar · 3 meses»: desde cuándo y hasta cuándo, y cuánto dura si son meses exactos. Vacío si no hay ninguna fecha. */
export const serviceRange = (startsAt: string | null | undefined, endsAt: string | null | undefined): string => {
  if (!startsAt && !endsAt) return "";
  if (!endsAt) return `Desde ${formatDay(startsAt!)}`;
  if (!startsAt) return `Hasta ${formatDay(endsAt)}`;
  const months = monthsBetween(startsAt, endsAt);
  return `${formatDay(startsAt)} → ${formatDay(endsAt)}${months ? ` · ${plural(months, "mes", "meses")}` : ""}`;
};
