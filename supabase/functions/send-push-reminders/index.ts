/**
 * send-push-reminders
 * Invocada cada minuto por pg_cron.
 *
 * Envía como notificación push los recordatorios programados (de contactos y de tareas) cuya hora ya llegó.
 *
 * Cada recordatorio se RESERVA antes de enviarse (pasa de «pending» a «sent» en una sola sentencia), así que si
 * dos pasadas se solapan nunca lo envían dos veces. A cambio, un fallo a mitad de envío no se reintenta: si nadie
 * lo recibió queda como «failed» con el motivo, y se ve en el recordatorio.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireInternal } from "../_shared/internal-auth.ts";
import { sendPushToUsers } from "../_shared/push.ts";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

type Reminder = { id: string; user_id: string; title: string; message: string };

async function markFailed(id: string, error: string) {
  await supabase.from("crm_push_reminders").update({ status: "failed", error }).eq("id", id);
}

Deno.serve(async (req) => {
  const denied = requireInternal(req);
  if (denied) return denied;

  const { data, error } = await supabase
    .from("crm_push_reminders")
    .update({ status: "sent", sent_at: new Date().toISOString() })
    .eq("status", "pending")
    .lte("remind_at", new Date().toISOString())
    .select("id, user_id, title, message");

  if (error) {
    console.error("[send-push-reminders] no se pudieron reservar:", error.message);
    return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { "Content-Type": "application/json" } });
  }

  let sent = 0;
  let failed = 0;
  for (const r of (data ?? []) as Reminder[]) {
    try {
      const res = await sendPushToUsers(supabase, [r.user_id], {
        title: r.title,
        body: r.message || "Recordatorio programado",
        url: "/crm",
      });
      if (res.successCount > 0) {
        sent++;
      } else {
        failed++;
        await markFailed(r.id, res.recipients === 0
          ? "No hay ningún dispositivo con las notificaciones activadas"
          : `Ningún dispositivo recibió la notificación (${res.errors.join(" · ")})`.slice(0, 500));
      }
    } catch (e) {
      failed++;
      await markFailed(r.id, e instanceof Error ? e.message : String(e));
    }
  }

  return new Response(JSON.stringify({ due: data?.length ?? 0, sent, failed }), { headers: { "Content-Type": "application/json" } });
});
