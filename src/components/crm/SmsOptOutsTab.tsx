import { useQuery } from "@tanstack/react-query";
import { Loader2, MessageSquareOff } from "lucide-react";
import { supabase } from "@/lib/supabase";

// Ajustes › SMS: quién se dio de baja del número toll-free. Lo llenan twilio-sms-webhook (respuesta STOP)
// y run-automations (Twilio rechaza el envío con 21610). A esos números ya no se les envía.

type Recipient = { phone: string; opted_out_at: string; opt_out_source: "stop" | "twilio_21610" | null };
type Contact = { id: string; name: string | null; phone: string | null };

const last10 = (p: string | null) => (p ?? "").replace(/\D/g, "").slice(-10);

export default function SmsOptOutsTab() {
  const { data, isLoading } = useQuery({
    queryKey: ["crm_sms_optouts"],
    queryFn: async () => {
      const [{ data: rows, error }, { data: contacts }] = await Promise.all([
        supabase.from("crm_sms_recipients").select("phone, opted_out_at, opt_out_source")
          .not("opted_out_at", "is", null).order("opted_out_at", { ascending: false }),
        supabase.from("crm_contacts").select("id, name, phone").not("phone", "is", null),
      ]);
      if (error) throw error;
      const byPhone = new Map<string, Contact>();
      for (const c of (contacts ?? []) as Contact[]) if (last10(c.phone)) byPhone.set(last10(c.phone), c);
      return ((rows ?? []) as Recipient[]).map((r) => ({ ...r, contact: byPhone.get(last10(r.phone)) }));
    },
  });

  if (isLoading) return <div className="flex justify-center py-10"><Loader2 size={18} className="animate-spin text-muted-foreground/50" /></div>;

  return (
    <div className="space-y-3">
      <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/40">
        Dados de baja ({data?.length ?? 0})
      </p>
      {!data?.length ? (
        <div className="rounded-2xl border border-border bg-card p-6 text-center">
          <MessageSquareOff size={22} className="mx-auto text-muted-foreground/40 mb-2" />
          <p className="text-sm text-muted-foreground">Nadie se ha dado de baja</p>
        </div>
      ) : (
        <div className="bg-card border rounded-2xl divide-y divide-border/50">
          {data.map((r) => (
            <div key={r.phone} className="flex items-center gap-3 px-4 py-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{r.contact?.name || r.phone}</p>
                {r.contact?.name && <p className="text-xs text-muted-foreground">{r.phone}</p>}
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs">{new Date(r.opted_out_at).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" })}</p>
                <p className="text-[10px] text-muted-foreground">{r.opt_out_source === "twilio_21610" ? "Twilio lo bloqueó" : "Respondió STOP"}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
