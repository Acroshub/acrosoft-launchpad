import webpush from "npm:web-push@3.6.7";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

let vapidConfigured = false;
function ensureVapid() {
  if (vapidConfigured) return;
  webpush.setVapidDetails(
    Deno.env.get("VAPID_SUBJECT") ?? "mailto:soporte@acrossoftware.com",
    Deno.env.get("VAPID_PUBLIC_KEY")!,
    Deno.env.get("VAPID_PRIVATE_KEY")!,
  );
  vapidConfigured = true;
}

// Cuántas suscripciones se envían en paralelo por tanda (evita saturar CPU/memoria de la
// función o el rate limit del push service en broadcasts grandes).
const SEND_BATCH_SIZE = 25;

type PushSubscriptionRow = { id: string; endpoint: string; p256dh: string; auth_key: string };

/** Lo que respondió el servicio de push (Apple, Google, Mozilla) por cada dispositivo. */
export type PushDevice = { host: string; ok: boolean; status?: number; detail?: string };

export type PushResult = {
  recipients: number; successCount: number; failureCount: number; errors: string[]; devices: PushDevice[];
};

/** De dónde sale el push, para el historial de Comunicaciones. */
export type PushLog = { source: "automation" | "system"; automationId?: string | null; accountId?: string | null };

/**
 * Envía una notificación push a las suscripciones activas de la lista de user_ids dada.
 * `userIds: null` = sin filtro, le pega a TODAS las suscripciones existentes.
 * Limpia automáticamente las suscripciones vencidas (404/410) que encuentre.
 * Si va al superadmin, queda en su hilo de Comunicaciones (RPC comm_log_push; un fallo ahí no corta el envío).
 */
export async function sendPushToUsers(
  supabase: SupabaseClient,
  userIds: string[] | null,
  payload: { title: string; body: string; url?: string },
  log: PushLog = { source: "system" },
): Promise<PushResult> {
  const result = await sendPush(supabase, userIds, payload);
  // «Enviado» en el historial = al menos un dispositivo lo aceptó. Si otro lo rechazó, se anota igual: antes ese
  // fallo se perdía y un dispositivo podía no recibir nunca nada sin que se notara.
  const partial = result.successCount > 0 && result.failureCount > 0
    ? `${result.failureCount} de ${result.recipients} dispositivos no lo aceptaron: ${result.errors.join(" · ")}`
    : null;
  try {
    const { error } = await supabase.rpc("comm_log_push", {
      p_user_ids: userIds,
      p_title: payload.title,
      p_body: payload.body,
      p_ok: result.successCount > 0,
      p_error: result.successCount > 0 ? partial
        : result.recipients === 0 ? "Ningún dispositivo con las notificaciones activadas"
        : result.errors.join(" · ").slice(0, 300) || "Ningún dispositivo la recibió",
      p_source: log.source,
      p_automation_id: log.automationId ?? null,
      p_account_id: log.accountId ?? null,
    });
    if (error) console.error("[push] historial:", error.message);
  } catch (e) {
    console.error("[push] historial:", e instanceof Error ? e.message : e);
  }
  return result;
}

async function sendPush(
  supabase: SupabaseClient,
  userIds: string[] | null,
  payload: { title: string; body: string; url?: string },
): Promise<PushResult> {
  if (userIds && userIds.length === 0) return { recipients: 0, successCount: 0, failureCount: 0, errors: [], devices: [] };
  ensureVapid();

  let query = supabase.from("crm_push_subscriptions").select("id, endpoint, p256dh, auth_key");
  if (userIds) query = query.in("user_id", userIds);
  const { data: subscriptions, error } = await query;
  if (error) throw error;

  const all = (subscriptions ?? []) as PushSubscriptionRow[];
  const json = JSON.stringify(payload);
  let successCount = 0;
  let failureCount = 0;
  const expiredIds: string[] = [];
  // Respuesta del servicio de push (Apple, Google, Mozilla) cuando rechaza el envío: «403 BadJwtToken», etc.
  const errors: string[] = [];
  const devices: PushDevice[] = [];

  const sendOne = async (sub: PushSubscriptionRow) => {
    const host = (() => { try { return new URL(sub.endpoint).host; } catch { return "push"; } })();
    try {
      const res = await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_key } },
        json,
        // Sin Urgency, Apple lo trata como «normal» y el iPhone puede retrasarlo o no mostrarlo
        // (bajo consumo, Enfoque). Todos estos avisos son alertas: prioridad alta y válidos 24 h.
        { urgency: "high", TTL: 86_400 },
      );
      successCount++;
      devices.push({ host, ok: true, status: (res as { statusCode?: number } | undefined)?.statusCode });
    } catch (err) {
      failureCount++;
      const { statusCode, body, message } = err as { statusCode?: number; body?: string; message?: string };
      if (statusCode === 404 || statusCode === 410) expiredIds.push(sub.id);
      const detail = String(body || message || "").slice(0, 120).replace(/\s+/g, " ").trim();
      errors.push(`${host} ${statusCode ?? ""} ${detail}`.replace(/\s+/g, " ").trim());
      devices.push({ host, ok: false, status: statusCode, detail });
    }
  };

  for (let i = 0; i < all.length; i += SEND_BATCH_SIZE) {
    await Promise.all(all.slice(i, i + SEND_BATCH_SIZE).map(sendOne));
  }

  if (expiredIds.length > 0) {
    await supabase.from("crm_push_subscriptions").delete().in("id", expiredIds);
  }

  // Un renglón por envío con lo que respondió cada servicio (sin datos personales: solo el servidor de push).
  console.log(`[push] ${all.length} dispositivo(s): ${
    devices.map((d) => `${d.host} ${d.ok ? "OK" : "FALLÓ"}${d.status ? ` ${d.status}` : ""}${d.detail ? ` ${d.detail}` : ""}`).join(" | ") || "ninguno"}`);

  return { recipients: all.length, successCount, failureCount, errors, devices };
}
