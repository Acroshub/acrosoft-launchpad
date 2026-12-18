import { CalendarDays, Check, Settings2, ShieldAlert, X } from "lucide-react";
import OnboardingWizard from "@/components/crm/OnboardingWizard";
import { useAccount } from "@/hooks/accountContext";
import PendingRemindersCard from "@/components/crm/PendingRemindersCard";
import ServiceTimeCard from "@/components/crm/ServiceTimeCard";
import { useState, useMemo, useEffect, useRef } from "react";
import { useContacts, useAppointments, useBusinessProfile, useUpsertBusinessProfile, useAdminAlerts, useResolveAdminAlert } from "@/hooks/useCrmData";
import type { View } from "@/pages/Crm";

const toDateKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const CrmOverview = ({ onNavigate, onOpenContact, isSuperAdmin }: {
  onNavigate?: (view: View) => void;
  onOpenContact?: (contactId: string) => void;
  isSuperAdmin?: boolean;
}) => {
  const { data: adminAlerts = [] } = useAdminAlerts();
  const resolveAlert = useResolveAdminAlert();
  const { data: contacts = [] } = useContacts();
  const { data: appointments = [] } = useAppointments();

  const { data: businessProfile } = useBusinessProfile();
  const upsertProfile = useUpsertBusinessProfile();
  const accountCtx = useAccount();
  const isOwner = !accountCtx || accountCtx.account.role === "owner";

  const [mobileOrder, setMobileOrder] = useState<"pendientes" | "citas">("pendientes");
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const orderInitialized = useRef(false);

  useEffect(() => {
    if (!businessProfile || orderInitialized.current) return;
    orderInitialized.current = true;
    const saved = Array.isArray(businessProfile.metrics_order) ? businessProfile.metrics_order as string[] : [];
    if (saved[0] === "citas") setMobileOrder("citas");
  }, [businessProfile]);

  const handleSetMobileOrder = (order: "pendientes" | "citas") => {
    setMobileOrder(order);
    setCustomizeOpen(false);
    // La preferencia de otra cuenta no se toca.
    if (isOwner) upsertProfile.mutate({ metrics_order: [order] });
  };

  const todayKey = useMemo(() => {
    const t = new Date();
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
  }, []);

  const todayAppointments = useMemo(
    () => appointments.filter(a => a.date === todayKey && a.status === "confirmed"),
    [appointments, todayKey]
  );

  // Superadmin: hoy y el resto de la semana. Subcuentas: hoy y todas las citas futuras, sin límite de fecha.
  const upcomingAppointments = useMemo(() => {
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0=Dom..6=Sáb
    const daysLeftInWeek = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;
    const weekEndKey = toDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysLeftInWeek));
    return appointments
      .filter(a => a.status === "confirmed" && a.date > todayKey && (isSuperAdmin ? a.date <= weekEndKey : true))
      .sort((a, b) => {
        if (a.date !== b.date) return a.date < b.date ? -1 : 1;
        return (a.hour * 60 + (a.minute ?? 0)) - (b.hour * 60 + (b.minute ?? 0));
      });
  }, [appointments, todayKey, isSuperAdmin]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches";
  const dateLabel = new Date().toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="space-y-6">

      {/* ── Header ── */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{greeting}</h1>
          <p className="text-sm text-muted-foreground mt-0.5 capitalize">{dateLabel}</p>
        </div>
        {isSuperAdmin && (
        <div className="relative shrink-0 lg:hidden">
          <button
            onClick={() => setCustomizeOpen(o => !o)}
            className={`h-9 px-3.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 ${
              customizeOpen
                ? "bg-primary text-white shadow-sm"
                : "bg-secondary text-secondary-foreground hover:bg-secondary/70"
            }`}
          >
            <Settings2 size={13} />
            <span className="hidden sm:inline">Personalizar</span>
          </button>
          {customizeOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setCustomizeOpen(false)} />
              <div className="absolute right-0 top-full mt-2 z-50 w-52 bg-card border rounded-2xl shadow-lg overflow-hidden py-1">
                <p className="px-3.5 pt-2 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/50">Orden en móvil</p>
                <button
                  onClick={() => handleSetMobileOrder("pendientes")}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-medium hover:bg-secondary/80 transition-colors"
                >
                  Pendientes primero
                  {mobileOrder === "pendientes" && <Check size={14} className="text-primary shrink-0" />}
                </button>
                <button
                  onClick={() => handleSetMobileOrder("citas")}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-medium hover:bg-secondary/80 transition-colors"
                >
                  Citas primero
                  {mobileOrder === "citas" && <Check size={14} className="text-primary shrink-0" />}
                </button>
              </div>
            </>
          )}
        </div>
        )}
      </div>

      {/* ── Alertas administrativas (solo superadmin, nunca visible al cliente SaaS) ── */}
      {isSuperAdmin && adminAlerts.length > 0 && (
        <div className="space-y-2">
          {adminAlerts.map(alert => (
            <div
              key={alert.id}
              className="w-full flex items-start gap-3 px-5 py-3.5 rounded-2xl border border-red-200 bg-red-50"
            >
              <div className="w-9 h-9 rounded-xl bg-red-500/15 flex items-center justify-center shrink-0">
                <ShieldAlert size={16} className="text-red-600" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-red-800">Alerta de sistema</p>
                <p className="text-xs text-red-600 mt-0.5">{alert.message}</p>
              </div>
              <button
                onClick={() => resolveAlert.mutate(alert.id)}
                title="Marcar como resuelta"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-red-500 hover:bg-red-100 transition-colors shrink-0"
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* ── Onboarding (incluye activar notificaciones push) ── */}
      {/* Solo el dueño: el staff y la agencia no completan los datos de otra cuenta. */}
      {onNavigate && isOwner && (
        <OnboardingWizard onNavigate={onNavigate} />
      )}

      <div className={`grid gap-4 lg:items-start ${isSuperAdmin ? "lg:grid-cols-2" : ""}`}>

      {/* ── Pendientes y Recordatorios (solo superadmin) ── */}
      {isSuperAdmin && (
        <PendingRemindersCard
          className={`${mobileOrder === "citas" ? "order-2" : "order-1"} lg:order-1`}
          onOpenTasks={() => onNavigate?.("tareas")}
          onOpenContact={(id) => (onOpenContact ? onOpenContact(id) : onNavigate?.("contacts"))}
        />
      )}

      {/* ── Columna derecha en PC: Tiempo de servicio (solo superadmin) encima de Citas.
            En celular el contenedor no existe (contents): la tarjeta va primero y Citas sigue el orden elegido. ── */}
      <div className="contents lg:flex lg:flex-col lg:gap-4 lg:order-2">
      {isSuperAdmin && (
        <ServiceTimeCard
          className="order-first"
          onOpenContact={(id) => (onOpenContact ? onOpenContact(id) : onNavigate?.("contacts"))}
        />
      )}

      {/* ── Grupo Citas ── */}
      <div className={`bg-card border rounded-2xl overflow-hidden ${mobileOrder === "citas" ? "order-1" : "order-2"} lg:order-none`}>
        <div className="px-5 py-4 border-b flex items-center justify-between">
          <h2 className="text-sm font-semibold">Citas</h2>
          {(todayAppointments.length + upcomingAppointments.length) > 0 && (
            <span className="text-xs font-bold bg-primary/10 text-primary px-2 py-0.5 rounded-full">
              {todayAppointments.length + upcomingAppointments.length}
            </span>
          )}
        </div>
        {todayAppointments.length === 0 && upcomingAppointments.length === 0 ? (
          <div className="px-5 py-10 flex flex-col items-center gap-2 text-center">
            <div className="w-10 h-10 rounded-2xl bg-secondary flex items-center justify-center">
              <CalendarDays size={18} className="text-muted-foreground/50" />
            </div>
            <p className="text-sm font-medium text-muted-foreground">Sin citas programadas</p>
            <p className="text-xs text-muted-foreground/60">Las citas confirmadas aparecerán aquí.</p>
          </div>
        ) : (
          <>
            <p className="px-5 pt-4 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/50">Hoy</p>
            {todayAppointments.length === 0 ? (
              <p className="px-5 pb-3 text-xs text-muted-foreground/60">Sin citas para hoy.</p>
            ) : (
              <div className="divide-y">
                {todayAppointments.map((a) => {
                  const contact = contacts.find(c => c.id === a.contact_id);
                  return (
                    <div key={a.id} className="px-4 py-3.5 flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-primary/10 flex flex-col items-center justify-center shrink-0">
                        <span className="text-xs font-bold text-primary leading-none">
                          {String(a.hour).padStart(2, "0")}
                        </span>
                        <span className="text-[9px] text-primary/60 leading-none mt-0.5">
                          :{String(a.minute ?? 0).padStart(2, "0")}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold truncate">{contact?.name ?? "Sin contacto"}</p>
                        {a.service && <p className="text-xs text-muted-foreground truncate">{a.service}</p>}
                      </div>
                      <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                    </div>
                  );
                })}
              </div>
            )}

            <p className="px-5 pt-4 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/50 border-t">{isSuperAdmin ? "Esta semana" : "Próximas"}</p>
            {upcomingAppointments.length === 0 ? (
              <p className="px-5 pb-4 text-xs text-muted-foreground/60">{isSuperAdmin ? "Sin más citas esta semana." : "Sin citas próximas."}</p>
            ) : (
              <div className="divide-y pb-1">
                {upcomingAppointments.map((a) => {
                  const contact = contacts.find(c => c.id === a.contact_id);
                  const d = new Date(`${a.date}T00:00:00`);
                  return (
                    <div key={a.id} className="px-4 py-3.5 flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-secondary flex flex-col items-center justify-center shrink-0">
                        <span className="text-[9px] font-bold text-muted-foreground leading-none uppercase">
                          {d.toLocaleDateString("es-ES", { weekday: "short" })}
                        </span>
                        <span className="text-xs font-bold text-foreground leading-none mt-0.5">
                          {d.getDate()}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold truncate">{contact?.name ?? "Sin contacto"}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {isSuperAdmin ? "" : `${d.toLocaleDateString("es-ES", { day: "numeric", month: "short" })} · `}{String(a.hour).padStart(2, "0")}:{String(a.minute ?? 0).padStart(2, "0")}{a.service ? ` · ${a.service}` : ""}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
      </div>

      </div>

    </div>
  );
};

export default CrmOverview;
