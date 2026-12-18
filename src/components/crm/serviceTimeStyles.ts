import type { Urgency } from "@/lib/serviceTime";

/** Colores de la barra y del texto según cuánta atención pide el servicio. */
export const SERVICE_BAR: Record<Urgency, string> = { ok: "bg-emerald-500", soon: "bg-amber-500", urgent: "bg-red-500" };
export const SERVICE_TEXT: Record<Urgency, string> = { ok: "text-foreground", soon: "text-amber-600", urgent: "text-red-600" };
