/** Conecta el aviso de reserva (booking-push.ts) con Supabase: lo comparten crm-calendar-book y ai-agent. */
import { notifyAdminOfBooking, publicAppointmentPath, type BookingPushInfo, type BookingPushStatus } from "./booking-push.ts";
import { sendPushToUsers } from "./push.ts";

export function pushBookingToAdmin(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  o: BookingPushInfo & { calendarOwnerId: string; calendarId: string; appointmentId: string; date: string },
): Promise<BookingPushStatus> {
  return notifyAdminOfBooking(
    {
      getAdminId: async () => {
        const { data } = await supabase.rpc("get_admin_user_id");
        return (data as string | null) ?? null;
      },
      getTenant: async () => {
        const [{ data: cal }, { data: profile }] = await Promise.all([
          supabase.from("crm_calendar_config").select("name, public_view_token").eq("id", o.calendarId).maybeSingle(),
          supabase.from("crm_business_profile").select("business_name").eq("user_id", o.calendarOwnerId).maybeSingle(),
        ]);
        return {
          label: profile?.business_name?.trim() || cal?.name?.trim() || "Cliente",
          url: cal?.public_view_token ? publicAppointmentPath(cal.public_view_token, o.appointmentId, o.date) : "/crm",
        };
      },
      send: async (adminId, payload) => {
        const r = await sendPushToUsers(supabase, [adminId], payload);
        console.log("[booking-push] suscripciones:", r.recipients, "ok:", r.successCount, "fallidas:", r.failureCount);
        return r;
      },
    },
    o,
  );
}
