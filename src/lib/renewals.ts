import type { CrmSale, CrmService } from "@/lib/supabase";
import { toDateKey } from "@/components/crm/DateRangePicker";

/** Con cuántos días de anticipación aparece el recordatorio. */
export const REMINDER_DAYS_AHEAD = 7;

/** Suma un intervalo de recurrencia a una fecha. */
export function addInterval(date: Date, interval: CrmService["recurring_interval"]): Date {
  const d = new Date(date);
  switch (interval) {
    case "semanal": d.setDate(d.getDate() + 7); break;
    case "trimestral": d.setMonth(d.getMonth() + 3); break;
    case "semestral": d.setMonth(d.getMonth() + 6); break;
    case "anual": d.setFullYear(d.getFullYear() + 1); break;
    default: d.setMonth(d.getMonth() + 1); break; // mensual
  }
  return d;
}

/**
 * La venta vigente de cada suscripción (contacto + servicio): la más reciente que no esté rechazada ni por aprobar.
 * Solo ella cuenta, así que borrar su fecha quita el recordatorio sin que reaparezca el de un pago anterior.
 */
export function latestSubscriptionSales(sales: CrmSale[]): Map<string, CrmSale> {
  const latest = new Map<string, CrmSale>();
  for (const s of sales) {
    if (!s.contact_id || !s.service_id || s.status === "rejected" || s.status === "pending_review") continue;
    const key = `${s.contact_id}|${s.service_id}`;
    const current = latest.get(key);
    if (!current || new Date(s.created_at) > new Date(current.created_at)) latest.set(key, s);
  }
  return latest;
}

/** Recordatorios de cobro: vencidos o que vencen dentro de los próximos días, los más urgentes primero. */
export function getReminders(sales: CrmSale[], today = new Date()): CrmSale[] {
  const limit = new Date(today);
  limit.setDate(limit.getDate() + REMINDER_DAYS_AHEAD);
  const limitKey = toDateKey(limit);
  return [...latestSubscriptionSales(sales).values()]
    .filter(s => !!s.next_renewal_date && s.next_renewal_date <= limitKey)
    .sort((a, b) => a.next_renewal_date!.localeCompare(b.next_renewal_date!));
}

export function dueLabel(dateKey: string, today = new Date()): string {
  const from = new Date(today); from.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(`${dateKey}T00:00:00`).getTime() - from.getTime()) / 86_400_000);
  if (days < 0) return `Vencido hace ${-days} día${days !== -1 ? "s" : ""}`;
  if (days === 0) return "Vence hoy";
  if (days === 1) return "Vence mañana";
  return `Vence en ${days} días`;
}
