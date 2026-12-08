import { BellRing, X } from "lucide-react";
import { formatAmount } from "@/lib/currencies";
import { dueLabel } from "@/lib/renewals";
import { toDateKey } from "@/components/crm/DateRangePicker";
import type { CrmSale } from "@/lib/supabase";

/** Recordatorios de cobros recurrentes dentro de Ventas. Cada uno se puede eliminar. */
const RenewalReminders = ({ reminders, onRegister, onDelete }: {
  reminders: CrmSale[];
  onRegister: (sale: CrmSale) => void;
  onDelete: (sale: CrmSale) => void;
}) => {
  if (reminders.length === 0) return null;
  const todayKey = toDateKey(new Date());

  return (
    <div className="bg-card border rounded-2xl overflow-hidden">
      <div className="px-5 py-3.5 border-b flex items-center gap-2.5">
        <BellRing size={14} className="text-amber-600" />
        <h2 className="text-sm font-semibold flex-1">Recordatorios de cobro</h2>
        <span className="text-xs font-bold bg-amber-500/15 text-amber-700 px-2 py-0.5 rounded-full">{reminders.length}</span>
      </div>
      <ul className="divide-y">
        {reminders.map(s => (
          <li key={s.id} className="px-5 py-3 flex items-center gap-3">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold truncate">{s.contact_name ?? "Cliente"}</p>
              <p className="text-xs text-muted-foreground truncate">
                {s.service_name ?? "Servicio"} · {formatAmount(s.next_renewal_amount ?? 0, s.next_renewal_currency)}
              </p>
              <p className={`text-[11px] font-medium mt-0.5 ${s.next_renewal_date! < todayKey ? "text-red-600" : "text-amber-700"}`}>
                {dueLabel(s.next_renewal_date!)}
              </p>
            </div>
            <button type="button" onClick={() => onRegister(s)} className="text-xs font-semibold text-primary hover:underline whitespace-nowrap">
              Registrar pago
            </button>
            <button
              type="button"
              onClick={() => onDelete(s)}
              aria-label={`Eliminar recordatorio de ${s.contact_name ?? "cliente"}`}
              title="Eliminar recordatorio"
              className="p-1.5 -mr-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors shrink-0"
            >
              <X size={15} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default RenewalReminders;
