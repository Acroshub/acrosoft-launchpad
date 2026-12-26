// Optimizaciones de un cliente: cuándo fue la última y cuándo toca la siguiente. Fechas «AAAA-MM-DD», en días enteros.
import { todayIso } from "@/lib/serviceTime";

export const FOLLOW_UP_DAYS = [3, 7] as const;

export const addDaysIso = (iso: string, days: number): string => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

export type Optimization = { id: string; contact_id: string; done_on: string; follow_up_days: number[] };

export type NextOptimization = { date: string; state: "upcoming" | "today" | "overdue" };

/** La más reciente de un cliente (por el día en que se hizo). */
export const lastOptimization = (list: Optimization[], contactId: string): Optimization | null =>
  list.filter((o) => o.contact_id === contactId).sort((a, b) => b.done_on.localeCompare(a.done_on))[0] ?? null;

/**
 * La siguiente sale de la última: la primera revisión elegida (3 o 7 días) que aún no pasó.
 * Si ya pasaron todas y no se registró otra, queda atrasada. Sin revisiones elegidas no hay siguiente.
 */
export const nextOptimization = (last: Optimization | null, today = todayIso()): NextOptimization | null => {
  if (!last || last.follow_up_days.length === 0) return null;
  const dates = last.follow_up_days.map((n) => addDaysIso(last.done_on, n)).sort();
  const date = dates.find((d) => d >= today) ?? dates[dates.length - 1];
  return { date, state: date === today ? "today" : date > today ? "upcoming" : "overdue" };
};
