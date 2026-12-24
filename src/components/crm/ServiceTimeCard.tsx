import { useMemo, useState } from "react";
import { ArrowUpRight, ChevronDown, Loader2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useClientAccounts, useContactAdAccounts, useContacts, useSaasServiceTimes } from "@/hooks/useCrmData";
import { useAccount } from "@/hooks/accountContext";
import AccountAvatar from "@/components/crm/AccountAvatar";
import { adPlatformLabel, shortAdUrl } from "@/lib/adAccounts";
import { serviceLabel, serviceRange, serviceSortKey, serviceTime, todayIso, urgency } from "@/lib/serviceTime";
import { SERVICE_BAR, SERVICE_TEXT } from "@/components/crm/serviceTimeStyles";

/** Lo que se despliega al tocar un cliente: abrir su ficha y los links de sus Ad Accounts (los de la ficha, que es donde se editan). */
const ClientDetails = ({ contactId, onOpenContact }: { contactId: string; onOpenContact?: (contactId: string) => void }) => {
  const { data: accounts = [], isLoading, isError } = useContactAdAccounts(contactId);
  return (
    <div className="px-5 pb-4 pt-1 space-y-3">
      {isLoading ? (
        <Loader2 size={14} className="animate-spin text-muted-foreground" />
      ) : isError || accounts.length === 0 ? (
        <p className="text-xs text-muted-foreground">{isError ? "No se pudieron cargar las Ad Accounts" : "Sin Ad Accounts"}</p>
      ) : (
        <ul className="border rounded-xl overflow-hidden divide-y" aria-label="Ad Accounts">
          {accounts.map((a) => (
            <li key={a.id}>
              <a href={a.url} target="_blank" rel="noopener noreferrer" title={a.url}
                className="flex items-center gap-2 px-3 py-2.5 hover:bg-secondary/40 transition-colors">
                <span className="text-[11px] font-semibold shrink-0 w-[78px]">{adPlatformLabel(a.platform)}</span>
                <span className="text-xs text-primary truncate flex-1 min-w-0">{shortAdUrl(a.url)}</span>
                <ArrowUpRight size={13} className="shrink-0 text-muted-foreground" />
              </a>
            </li>
          ))}
        </ul>
      )}
      {onOpenContact && (
        <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={() => onOpenContact(contactId)}>
          <UserRound size={14} /> Abrir Contacto
        </Button>
      )}
    </div>
  );
};

/**
 * Tiempo de servicio de cada cliente SaaS activo (solo superadmin): su negocio con el mismo icono del selector de cuentas, cuándo
 * empezó, cuánto le queda y una barra que se va vaciando. La fecha de inicio y la duración se ponen en la ficha del cliente › Servicio
 * (no tienen que ver con el acceso SaaS). Los pausados no cuentan: van aparte, en una lista cerrada al final.
 * Tocar un cliente despliega sus Ad Accounts y el botón para abrir su ficha (uno abierto a la vez).
 */
const ServiceTimeCard = ({ onOpenContact, className = "" }: { onOpenContact?: (contactId: string) => void; className?: string }) => {
  const { data: access = [] } = useSaasServiceTimes();
  const { data: contacts = [] } = useContacts();
  const { data: clientAccounts = [] } = useClientAccounts();
  const accountCtx = useAccount();

  const [showPaused, setShowPaused] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const toggle = (contactId: string) => setOpenId((id) => (id === contactId ? null : contactId));

  const allRows = useMemo(() => {
    const today = todayIso();
    const contactById = new Map(contacts.map((c) => [c.id, c]));
    const clientUserByContact = new Map(clientAccounts.filter((a) => !a.deleted_at && a.client_user_id).map((a) => [a.contact_id, a.client_user_id!]));
    const accountById = new Map((accountCtx?.accounts ?? []).map((a) => [a.id, a]));
    return access
      .filter((a) => contactById.has(a.contact_id))
      .map((a) => {
        const contact = contactById.get(a.contact_id)!;
        const accountId = clientUserByContact.get(a.contact_id);
        // El negocio es el nombre de su cuenta (el que sale en el selector de cuentas); si aún no tiene cuenta, su empresa o su nombre.
        const accountName = accountId ? accountById.get(accountId)?.name : undefined;
        const business = (accountName && !accountName.includes("@") ? accountName : "") || contact.company?.trim() || contact.name;
        const time = serviceTime(a.service_starts_at, a.service_ends_at, today);
        return {
          ...a, time, urgency: urgency(time), business,
          // Mismo id que usa el selector, para que el color del icono coincida; sin cuenta, el del contacto.
          avatarId: accountId ?? contact.id,
          person: contact.name.trim().toLowerCase() === business.trim().toLowerCase() ? "" : contact.name,
        };
      })
      .sort((a, b) => serviceSortKey(a.time) - serviceSortKey(b.time) || a.business.localeCompare(b.business));
  }, [access, contacts, clientAccounts, accountCtx]);

  const rows = allRows.filter((r) => r.status === "active");
  const paused = allRows.filter((r) => r.status !== "active").sort((a, b) => a.business.localeCompare(b.business));

  if (allRows.length === 0) return null;

  return (
    <section className={`bg-card border rounded-2xl overflow-hidden ${className}`} aria-label="Tiempo de servicio">
      <div className="px-5 py-4 border-b flex items-center justify-between">
        <h2 className="text-sm font-semibold">Tiempo de servicio</h2>
        <span className="text-xs font-bold bg-primary/10 text-primary px-2 py-0.5 rounded-full">{rows.length}</span>
      </div>
      <ul className="divide-y">
        {rows.map((r) => {
          const t = r.time;
          const fraction = t.state === "running" ? t.fraction : t.state === "upcoming" ? 1 : 0;
          const range = serviceRange(r.service_starts_at, r.service_ends_at);
          return (
            <li key={r.contact_id}>
              <button
                type="button"
                aria-expanded={openId === r.contact_id}
                onClick={() => toggle(r.contact_id)}
                className="w-full px-5 py-3.5 text-left flex items-start gap-3 hover:bg-secondary/40 transition-colors"
              >
                <AccountAvatar id={r.avatarId} name={r.business} className="w-9 h-9 text-sm" />
                <span className="flex-1 min-w-0 space-y-2">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold truncate">{r.business}</span>
                      {r.person && <span className="block text-[11px] text-muted-foreground truncate">{r.person}</span>}
                    </span>
                    <span className={`text-xs font-semibold shrink-0 tabular-nums ${t.state === "open" || t.state === "upcoming" ? "text-muted-foreground" : SERVICE_TEXT[r.urgency]}`}>
                      {serviceLabel(t)}
                    </span>
                  </span>
                  {t.state !== "open" && (
                    <span
                      role="progressbar"
                      aria-label={`Tiempo restante de ${r.business}`}
                      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fraction * 100)}
                      className="block h-2 rounded-full bg-secondary overflow-hidden"
                    >
                      <span className={`block h-full rounded-full transition-[width] duration-500 ${SERVICE_BAR[r.urgency]}`} style={{ width: `${fraction * 100}%` }} />
                    </span>
                  )}
                  {range && <span className="block text-[11px] text-muted-foreground tabular-nums">{range}</span>}
                </span>
                <ChevronDown size={15} className={`mt-0.5 shrink-0 text-muted-foreground transition-transform ${openId === r.contact_id ? "rotate-180" : ""}`} />
              </button>
              {openId === r.contact_id && <ClientDetails contactId={r.contact_id} onOpenContact={onOpenContact} />}
            </li>
          );
        })}
      </ul>
      {paused.length > 0 && (
        <div className={rows.length > 0 ? "border-t" : ""}>
          <button
            type="button"
            aria-expanded={showPaused}
            onClick={() => setShowPaused((v) => !v)}
            className="w-full px-5 py-2.5 flex items-center gap-1.5 text-xs text-muted-foreground hover:bg-secondary/40 transition-colors"
          >
            <ChevronDown size={13} className={`shrink-0 transition-transform ${showPaused ? "" : "-rotate-90"}`} />
            Pausados ({paused.length})
          </button>
          {showPaused && (
            <ul className="divide-y border-t">
              {paused.map((r) => (
                <li key={r.contact_id}>
                  <button
                    type="button"
                    aria-expanded={openId === r.contact_id}
                onClick={() => toggle(r.contact_id)}
                    className="w-full px-5 py-2.5 text-left flex items-center gap-3 hover:bg-secondary/40 transition-colors"
                  >
                    <AccountAvatar id={r.avatarId} name={r.business} className="w-7 h-7 text-[11px] opacity-50" />
                    <span className="flex-1 min-w-0 text-muted-foreground">
                      <span className="block text-sm truncate">{r.business}</span>
                      {r.person && <span className="block text-[11px] truncate">{r.person}</span>}
                    </span>
                    <ChevronDown size={15} className={`shrink-0 text-muted-foreground transition-transform ${openId === r.contact_id ? "rotate-180" : ""}`} />
                  </button>
                  {openId === r.contact_id && <ClientDetails contactId={r.contact_id} onOpenContact={onOpenContact} />}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};

export default ServiceTimeCard;
