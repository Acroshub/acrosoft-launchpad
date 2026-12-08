/**
 * Aviso push al superadmin cuando alguien reserva en CUALQUIER calendario (formulario público o agente IA).
 *
 *   - Calendario propio del admin (kit + consultoría gratis): título según la landing, abre el CRM.
 *   - Calendario de un cliente: título con el nombre de su negocio; si tiene link público de solo lectura, el aviso
 *     abre esa cita ahí (el admin no ve los calendarios ajenos dentro de /crm).
 *
 * Este archivo no importa nada pesado (el envío real se inyecta con `deps.send`) para poder probarlo sin red ni VAPID.
 * Reglas: nunca lanza (una reserva ya hecha no puede fallar por un aviso) y nunca espera más de `timeoutMs`.
 */
import { formatWhen } from "./booking-meta.ts";

/** Lo máximo que la reserva espera al aviso antes de responderle a quien reservó. */
export const BOOKING_PUSH_TIMEOUT_MS = 4000;

/** Etiqueta con la que `consultoria-mkt-tree` (la landing de la consultoría) manda `booking_meta.source`. */
const SOURCE_CONSULTORIA = "consultoria-mkt-tree";

export interface BookingPushInfo {
  /** `booking_meta.source` ya saneado: «consultoria-mkt-tree» o vacío (la llamada del kit no manda ninguno). */
  source: string;
  /** Nombre de quien reservó (o su correo / teléfono si no dio nombre). */
  name: string;
  business: string;
  scheduledMs: number;
  /** Zona del calendario: la hora del aviso es la misma que se ve en ese calendario (lleva la sigla de la zona). */
  tz: string;
  /** Solo para calendarios de clientes: nombre de su negocio (o del calendario) y a dónde lleva el aviso. */
  tenant?: { label: string; url: string };
}

export interface BookingPushPayload { title: string; body: string; url: string }

export function bookingPushLabel(source: string): string {
  if (source === SOURCE_CONSULTORIA) return "Consultoría gratis";
  if (!source) return "Llamada del kit";
  return source;
}

/** Ruta de la vista pública abierta en una cita concreta. */
export function publicAppointmentPath(token: string, appointmentId: string, date: string): string {
  return `/calendario/${token}?cita=${appointmentId}&fecha=${date}`;
}

export function buildBookingPushPayload(o: BookingPushInfo): BookingPushPayload {
  const who = (o.name || "").trim() || "Alguien";
  const business = (o.business || "").trim();
  return {
    title: `📅 Nueva cita · ${o.tenant ? o.tenant.label : bookingPushLabel(o.source)}`,
    body: `${business ? `${who} · ${business}` : who}\n${formatWhen(o.scheduledMs, o.tz)}`,
    // El CRM es una sola ruta (las secciones son estado interno): no hay enlace directo al calendario.
    url: o.tenant?.url || "/crm",
  };
}

export type BookingPushStatus = "sent" | "skipped" | "timeout" | "error";

export interface BookingPushDeps {
  /** Id del superadmin (RPC `get_admin_user_id`). */
  getAdminId: () => Promise<string | null>;
  /** Datos del calendario de un cliente para el aviso. Solo se consulta si el calendario no es del admin. */
  getTenant?: () => Promise<{ label: string; url: string }>;
  /** Manda el push a ese usuario. */
  send: (adminId: string, payload: BookingPushPayload) => Promise<unknown>;
}

/**
 * Avisa al superadmin de la reserva. Devuelve qué pasó; nunca lanza.
 *  sent     el push salió hacia el push service (no garantiza que el aparato lo muestre)
 *  skipped  no hay admin
 *  timeout  tardó más de `timeoutMs`; se deja de esperar (el envío sigue por su cuenta)
 *  error    algo falló; la reserva sigue valiendo
 */
export async function notifyAdminOfBooking(
  deps: BookingPushDeps,
  o: BookingPushInfo & { calendarOwnerId: string },
  timeoutMs: number = BOOKING_PUSH_TIMEOUT_MS,
): Promise<BookingPushStatus> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const adminId = await deps.getAdminId();
    if (!adminId) return "skipped";
    let tenant = o.tenant;
    if (adminId !== o.calendarOwnerId && !tenant) {
      // Si no se pueden leer los datos del cliente, el aviso sale igual con un título genérico.
      tenant = await deps.getTenant?.().catch(() => undefined) ?? { label: "Cliente", url: "/crm" };
    }
    const sending = deps.send(adminId, buildBookingPushPayload({ ...o, tenant })).then(() => "sent" as const);
    const timeout = new Promise<"timeout">((resolve) => { timer = setTimeout(() => resolve("timeout"), timeoutMs); });
    return await Promise.race([sending, timeout]);
  } catch (e) {
    console.error("[booking-push] no se pudo avisar (la reserva sigue valiendo):", e);
    return "error";
  } finally {
    if (timer) clearTimeout(timer);
  }
}
