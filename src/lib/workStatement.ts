// Cálculo de lo que se debe por horas y proyectos. Lo usan la sección «Expandlogy» del CRM y el link público.

export type WorkKind = "normal" | "overtime" | "project";

export interface WorkLine {
  /** YYYY-MM-DD */
  work_date: string;
  job: string;
  description: string;
  kind: WorkKind;
  minutes: number | null;
  amount: number | null;
}
export interface WorkRate { year: number; normal_rate: number | null; overtime_rate: number | null }

export interface HoursGroup { kind: "normal" | "overtime"; year: number; minutes: number; rate: number | null; total: number }

export const DEFAULT_JOB = "Ciclos Todoist";
export const DEFAULT_DESCRIPTION = "Descripción en Slack";
/** Años con tarifa que se ofrecen siempre. Antes de FIRST_YEAR no se registran trabajos ni tarifas. */
export const FIRST_YEAR = 2026;
export const LAST_YEAR = 2027;

export const KIND_LABEL: Record<WorkKind, string> = { normal: "Hora normal", overtime: "Hora extra", project: "Por proyecto" };

const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export const yearOf = (date: string) => Number(date.slice(0, 4));

export const rateFor = (kind: "normal" | "overtime", year: number, rates: WorkRate[]): number | null => {
  const r = rates.find((x) => x.year === year);
  return (kind === "normal" ? r?.normal_rate : r?.overtime_rate) ?? null;
};

/** Monto de un trabajo; null si falta la tarifa de su año. */
export const lineAmount = (e: WorkLine, rates: WorkRate[]): number | null => {
  if (e.kind === "project") return e.amount ?? 0;
  const rate = rateFor(e.kind, yearOf(e.work_date), rates);
  return rate === null ? null : round2(((e.minutes ?? 0) * rate) / 60);
};

/**
 * Totales. Las horas se suman por tipo y año y se multiplican una sola vez por su tarifa: así
 * «horas × tarifa» siempre cuadra con el total, sin centavos perdidos por redondear línea a línea.
 */
export const summarizeWork = (entries: WorkLine[], rates: WorkRate[]) => {
  const groups = new Map<string, HoursGroup>();
  for (const e of entries) {
    if (e.kind === "project") continue;
    const year = yearOf(e.work_date);
    const key = `${year}-${e.kind}`;
    const g = groups.get(key) ?? { kind: e.kind, year, minutes: 0, rate: rateFor(e.kind, year, rates), total: 0 };
    g.minutes += e.minutes ?? 0;
    groups.set(key, g);
  }
  const hours = [...groups.values()]
    .map((g) => ({ ...g, total: g.rate === null ? 0 : round2((g.minutes * g.rate) / 60) }))
    .sort((a, b) => a.year - b.year || a.kind.localeCompare(b.kind));
  const projects = entries.filter((e) => e.kind === "project");
  const hoursTotal = round2(hours.reduce((s, g) => s + g.total, 0));
  const projectsTotal = round2(projects.reduce((s, e) => s + (e.amount ?? 0), 0));
  return {
    hours, projects, hoursTotal, projectsTotal,
    minutes: hours.reduce((s, g) => s + g.minutes, 0),
    total: round2(hoursTotal + projectsTotal),
    missingRates: hours.filter((g) => g.rate === null),
  };
};

/** Años con tarifa editable: 2026 y 2027 (y los siguientes cuando lleguen), más los que tengan trabajos o tarifa. */
export const rateYears = (entries: WorkLine[], rates: WorkRate[], today = new Date()): number[] => {
  const years = new Set([...entries.map((e) => yearOf(e.work_date)), ...rates.map((r) => r.year)]);
  for (let y = FIRST_YEAR; y <= Math.max(LAST_YEAR, today.getFullYear()); y++) years.add(y);
  return [...years].filter((y) => y >= FIRST_YEAR).sort((a, b) => a - b);
};

export const money = (v: number) =>
  `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const duration = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h > 0 && `${h} h`, (m > 0 || h === 0) && `${m} min`].filter(Boolean).join(" ");
};

/** Hoy en la hora local, como YYYY-MM-DD. */
export const todayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const localDate = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const dayLabel = (date: string) =>
  localDate(date).toLocaleDateString("es", { day: "numeric", month: "short" }).replace(".", "");
export const monthLabelOf = (date: string) =>
  localDate(date).toLocaleDateString("es", { month: "long", year: "numeric" });

/** Agrupa por mes respetando el orden recibido (más reciente primero). */
export const groupByMonth = <T extends WorkLine>(entries: T[]) => {
  const months = new Map<string, T[]>();
  for (const e of entries) {
    const key = e.work_date.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), e]);
  }
  return [...months.entries()].map(([key, items]) => ({ key, label: monthLabelOf(items[0].work_date), items }));
};

/** Link de pago listo para guardar: agrega https:// si falta. null si no es un link web válido. */
export const normalizePaymentUrl = (raw: string): string | null => {
  const v = raw.trim();
  if (!v) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(v) ? v : `https://${v}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes(".") ? url.href : null;
  } catch {
    return null;
  }
};

export const newPublicToken = () =>
  [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Pago mensual fijo de Wispr que se suma en el mensaje. */
export const WISPR_PAYMENT = 15;

/** Mensaje mensual para enviar por chat, con el link público y el total de la tabla visible en él. */
export const paymentMessage = (url: string, total: number) => `Hola Jose. Aqui te envio los detalles de trabajo del último mes:

${url}

Total trabajado: ${money(total)}
Pago Wispr: $${WISPR_PAYMENT}
Pago Bonos Opcionales: Monto a decisión de José
Bono 1: $…
Bono 2: $…
Bono 3: $…

*👉 Total sin bonos: ${money(round2(total + WISPR_PAYMENT))}*

Para pagar: Podrás encontrar un botón de pago en el link que te compartí arriba`;
