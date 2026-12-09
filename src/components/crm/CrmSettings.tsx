import { useState } from "react";
import { Loader2, Users, ChevronDown, ChevronRight, ChevronLeft, Mail, ToggleLeft, ToggleRight, BellOff, CheckCircle2, AlertCircle, AlertTriangle, Clock, Send, Bell, User, Store } from "lucide-react";
import { useReminders, useAdminAlerts, useResolveAdminAlert, type AdminAlert } from "@/hooks/useCrmData";
import { useStaffPermissions } from "@/hooks/useAuth";
import CrmMyAccount from "@/components/crm/CrmMyAccount";
import CrmBusiness from "@/components/crm/CrmBusiness";
import StaffTab from "@/components/crm/StaffTab";
import type { CrmReminder } from "@/lib/supabase";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { usePushSubscriptionStatus, useSubscribeToPush, useUnsubscribeFromPush, isPushSupported } from "@/hooks/usePushNotifications";

// ─── Reminders Tab ───────────────────────────────────────────────────────────

const STATUS_ICON: Record<CrmReminder["status"], React.ReactNode> = {
  pending:  <Clock size={12} className="text-yellow-500" />,
  sent:     <CheckCircle2 size={12} className="text-emerald-500" />,
  failed:   <AlertCircle size={12} className="text-destructive" />,
  skipped:  <BellOff size={12} className="text-muted-foreground" />,
};
const STATUS_LABEL_R: Record<CrmReminder["status"], string> = {
  pending: "Pendiente", sent: "Enviado", failed: "Error", skipped: "Omitido",
};

const RemindersTab = () => {
  const { data: reminders = [], isLoading: loadingReminders } = useReminders();
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const thisMonth = new Date();
  thisMonth.setDate(1); thisMonth.setHours(0, 0, 0, 0);
  const sentThisMonth = reminders.filter(
    r => r.status === "sent" && new Date(r.sent_at ?? r.created_at) >= thisMonth
  ).length;

  return (
    <div className="space-y-6">

      {/* ─── History ─── */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground/60">
            Historial ({reminders.length})
          </p>
          {sentThisMonth > 0 && (
            <span className="text-[11px] text-muted-foreground bg-secondary border rounded-lg px-2.5 py-1 font-medium">
              {sentThisMonth} enviados este mes
            </span>
          )}
        </div>

        {loadingReminders ? (
          <div className="flex justify-center py-10">
            <Loader2 size={20} className="animate-spin text-muted-foreground" />
          </div>
        ) : reminders.length === 0 ? (
          <div className="text-center py-16 bg-card border rounded-2xl">
            <Send size={28} className="mx-auto text-muted-foreground/20 mb-3" />
            <p className="text-sm text-muted-foreground">Sin recordatorios enviados aún.</p>
          </div>
        ) : (
          <div className="bg-card border rounded-2xl overflow-hidden">
            {reminders.slice(0, 50).map((r, i) => {
              const isExpanded = expandedId === r.id;
              return (
                <div key={r.id} className={i < reminders.length - 1 ? "border-b" : ""}>
                  {/* Row */}
                  <button
                    className="w-full px-5 py-3.5 flex items-center gap-3 text-left hover:bg-secondary/30 transition-colors"
                    onClick={() => setExpandedId(isExpanded ? null : r.id)}
                  >
                    <div className="shrink-0">{STATUS_ICON[r.status]}</div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium truncate">{r.subject ?? r.message}</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        {r.type === "email" ? "Email" : "WhatsApp"}
                        {r.recipient_email && ` · ${r.recipient_email}`}
                        {r.recipient_phone && ` · ${r.recipient_phone}`}
                        {r.is_auto && " · Auto"}
                      </p>
                    </div>
                    <div className="text-right shrink-0 flex flex-col items-end gap-1">
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                        r.status === "sent"    ? "bg-emerald-50 text-emerald-700 border-emerald-200" :
                        r.status === "failed"  ? "bg-red-50 text-red-700 border-red-200" :
                        r.status === "skipped" ? "bg-secondary text-muted-foreground border-border" :
                                                "bg-yellow-50 text-yellow-700 border-yellow-200"
                      }`}>
                        {STATUS_LABEL_R[r.status]}
                      </span>
                      <p className="text-[10px] text-muted-foreground tabular-nums">
                        {new Date(r.scheduled_at).toLocaleString("es-ES", {
                          day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
                        })}
                      </p>
                    </div>
                    <ChevronDown
                      size={13}
                      className={`text-muted-foreground shrink-0 transition-transform ${isExpanded ? "rotate-180" : ""}`}
                    />
                  </button>

                  {/* Expanded content */}
                  {isExpanded && (
                    <div className="px-5 pb-4 pt-1 bg-secondary/10 border-t space-y-2">
                      {r.subject && (
                        <div>
                          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">Asunto</p>
                          <p className="text-xs text-foreground">{r.subject}</p>
                        </div>
                      )}
                      <div>
                        <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">Mensaje</p>
                        <p className="text-xs text-foreground leading-relaxed whitespace-pre-wrap">{r.message}</p>
                      </div>
                      {r.error && (
                        <div>
                          <p className="text-[10px] font-semibold text-destructive uppercase tracking-wider mb-1">Error</p>
                          <p className="text-xs text-destructive/80">{r.error}</p>
                        </div>
                      )}
                      {r.sent_at && (
                        <p className="text-[10px] text-muted-foreground">
                          Enviado: {new Date(r.sent_at).toLocaleString("es-ES", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

// ─── General Tab (admin only) ─────────────────────────────────────────────────

// ─── Settings shell ───────────────────────────────────────────────────────────

// ─── Notificaciones Tab ─────────────────────────────────────────────────────────

const NotificationsTab = () => {
  const { permission, hasSubscription, checked } = usePushSubscriptionStatus();
  const subscribe = useSubscribeToPush();
  const unsubscribe = useUnsubscribeFromPush();

  const isOn = hasSubscription;
  const isDenied = permission === "denied";
  const isUnsupported = !isPushSupported() || permission === "unsupported";
  const pending = subscribe.isPending || unsubscribe.isPending;

  const handleToggle = () => {
    if (isOn) {
      unsubscribe.mutate(undefined, {
        onError: () => toast.error("No se pudieron desactivar las notificaciones"),
        onSuccess: () => toast.success("Notificaciones desactivadas en este dispositivo"),
      });
    } else {
      subscribe.mutate(undefined, {
        onError: (err) => toast.error(err instanceof Error ? err.message : "No se pudieron activar las notificaciones"),
        onSuccess: () => toast.success("Notificaciones activadas en este dispositivo"),
      });
    }
  };

  return (
    <div className="rounded-2xl border bg-card p-5 flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-semibold flex items-center gap-1.5">
          Notificaciones push en este dispositivo
          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full uppercase tracking-wide bg-secondary text-secondary-foreground">Beta</span>
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          {isUnsupported
            ? "Este navegador no soporta notificaciones push."
            : isDenied
            ? "Están bloqueadas desde el navegador. Para reactivarlas, cambiá el permiso de notificaciones de este sitio en la configuración de tu navegador."
            : "Solo aplica a este dispositivo/navegador — si usás el CRM en el celular y en la compu, activalo en cada uno por separado."}
        </p>
      </div>
      <button
        onClick={handleToggle}
        disabled={!checked || pending || isUnsupported || isDenied}
        title={isOn ? "Desactivar notificaciones" : "Activar notificaciones"}
        className="shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {pending
          ? <Loader2 size={24} className="animate-spin text-muted-foreground" />
          : isOn
          ? <ToggleRight size={26} className="text-emerald-600" />
          : <ToggleLeft size={26} className="text-muted-foreground" />}
      </button>
    </div>
  );
};

export type SettingsTabId = TabId;
type TabId = "cuenta" | "negocio" | "staff" | "reminders" | "saas" | "notificaciones" | "alertas";

// ─── Notificaciones Críticas (admin) ──────────────────────────────────────────
// Solo lo que está roto AHORA: no se guarda historial. Al resolverse (o al cerrarla
// a mano) la alerta se borra. Nace del incidente del 16/08: el webhook estuvo 21h sin
// guardar mensajes y nadie se enteró. wa-health-check comprueba cada 5 minutos.

const ALERT_FALLBACK_TITLES: Record<string, string> = {
  wa_messages_not_saved:    "No se están guardando los mensajes",
  wa_send_failures:         "Meta está rechazando los envíos",
  wa_ai_not_replying:       "La IA dejó de responder",
  wa_webhook_disconnected:  "WhatsApp desconectado de Meta",
  wa_followups_stuck:       "Seguimientos automáticos atascados",
  wa_inbox_discarded:       "Mensajes perdidos definitivamente",
  wa_inbox_stuck:           "Mensajes esperando sin procesarse",
  cache_filler_insufficient:"Relleno de caché insuficiente",
};

function tiempoRelativo(iso: string): string {
  const seg = (Date.now() - new Date(iso).getTime()) / 1000;
  if (seg < 60)     return "hace un momento";
  if (seg < 3600)   return `hace ${Math.floor(seg / 60)} min`;
  if (seg < 86_400) return `hace ${Math.floor(seg / 3600)} h`;
  return new Date(iso).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

const AlertasCriticasTab = () => {
  const { data: abiertas = [], isLoading } = useAdminAlerts();
  const resolver = useResolveAdminAlert();

  const Tarjeta = ({ a }: { a: AdminAlert }) => {
    const critica  = a.severity === "critical";
    const titulo   = a.title ?? ALERT_FALLBACK_TITLES[a.type] ?? a.type;
    return (
      <div className={`rounded-2xl border p-4 ${
        critica ? "border-destructive/40 bg-destructive/5" : "border-amber-500/40 bg-amber-500/5"
      }`}>
        <div className="flex items-start gap-3">
          <span className="text-base leading-none mt-0.5 shrink-0">
            {critica ? "🔴" : "🟠"}
          </span>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="text-sm font-semibold">{titulo}</p>
              <Badge variant="outline" className="text-[10px] font-medium">
                {a.tenant_label ?? "Global"}
              </Badge>
              {a.occurrences > 1 && (
                <span className="text-[10px] text-muted-foreground">
                  {a.occurrences} veces
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed mt-1.5">{a.message}</p>
            <p className="text-[10px] text-muted-foreground/60 mt-2">
              {`Empezó ${tiempoRelativo(a.created_at)} · última vez ${tiempoRelativo(a.last_occurred_at)}`}
            </p>
          </div>
          <button
            onClick={() => resolver.mutate(a.id)}
            disabled={resolver.isPending}
            title="Descartar esta alerta"
            className="text-[10px] px-2.5 py-1 rounded-lg border border-border text-muted-foreground hover:bg-secondary transition-colors shrink-0"
          >
            Cerrar
          </button>
        </div>
      </div>
    );
  };

  if (isLoading) {
    return <div className="flex justify-center py-10"><Loader2 size={18} className="animate-spin text-muted-foreground/50" /></div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold">Notificaciones Críticas</h3>
        <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
          Fallos del Agente IA de WhatsApp. Se revisa cada 5 minutos y solo tú recibes
          el aviso por notificación push — ni los dueños de negocio ni su equipo ven esto.
        </p>
      </div>

      {abiertas.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-6 text-center">
          <CheckCircle2 size={22} className="mx-auto text-emerald-500 mb-2" />
          <p className="text-sm font-medium">Todo funcionando</p>
          <p className="text-xs text-muted-foreground mt-1">
            Ningún problema activo en este momento.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/40">
            Activos ({abiertas.length})
          </p>
          {abiertas.map(a => <Tarjeta key={a.id} a={a} />)}
        </div>
      )}
    </div>
  );
};

type TabDef = {
  id: TabId;
  label: string;
  description: string;
  icon: React.ElementType;
  group: string;
  Component: React.ComponentType<{ isSuperAdmin?: boolean }>;
  adminOnly?: boolean;
  saasClientVisible?: boolean; // override adminOnly para clientes SaaS
};

const ALL_TABS: TabDef[] = [
  { id: "cuenta",        label: "Mi Cuenta",         description: "Tu información personal",    icon: User,          group: "General",                                                  Component: CrmMyAccount        },
  { id: "negocio",       label: "Mi Negocio",        description: "Información y perfil del negocio", icon: Store,   group: "General",                                                  Component: CrmBusiness         },
  { id: "staff",         label: "Staff",             description: "Equipo y permisos",          icon: Users,         group: "General",      adminOnly: true,  saasClientVisible: true,   Component: StaffTab            },
  { id: "notificaciones",label: "Notificaciones",    description: "Permiso de notificaciones push", icon: Bell,      group: "General",                                                  Component: NotificationsTab    },
  { id: "reminders",     label: "Historial de Comunicaciones", description: "Email y WhatsApp", icon: Mail,          group: "Comunicación",                                             Component: RemindersTab        },
  { id: "alertas",       label: "Notificaciones Críticas", description: "Fallos del Agente IA de WhatsApp", icon: AlertTriangle, group: "Sistema", adminOnly: true,            Component: AlertasCriticasTab  },
];

const SETTINGS_GROUPS = ["General", "Comunicación", "Sistema"];

const CrmSettings = ({
  isSuperAdmin, isSaasClient, initialTab,
}: {
  isSuperAdmin?: boolean;
  isSaasClient?: boolean;
  initialTab?: TabId;
}) => {
  const { isStaff, can } = useStaffPermissions();
  const visibleTabs = ALL_TABS.filter((t) => {
    // El staff solo ve su cuenta y, con permiso, los datos del negocio.
    if (isStaff) return t.id === "cuenta" || (t.id === "negocio" && can("mi_negocio_datos", "read"));
    if (t.adminOnly && !isSuperAdmin && !(t.saasClientVisible && isSaasClient)) return false;
    return true;
  });

  const [selectedId, setSelectedId] = useState<TabId>(initialTab ?? "cuenta");
  const [showMobileContent, setShowMobileContent] = useState(!!initialTab);

  const activeTab = visibleTabs.find((t) => t.id === selectedId) ?? visibleTabs[0];
  const { Component } = activeTab;

  const handleSelect = (id: TabId) => {
    setSelectedId(id);
    setShowMobileContent(true);
  };

  const renderMenu = (activeSel?: TabId) => (
    <div className="space-y-4">
      {SETTINGS_GROUPS.map((group) => {
        const items = visibleTabs.filter((t) => t.group === group);
        if (!items.length) return null;
        return (
          <div key={group}>
            <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/40 px-1 mb-1.5">
              {group}
            </p>
            <div className="bg-card border rounded-2xl overflow-hidden divide-y divide-border/50">
              {items.map((t) => {
                const Icon = t.icon;
                const isActive = t.id === activeSel;
                return (
                  <button
                    key={t.id}
                    onClick={() => handleSelect(t.id)}
                    className={`w-full flex items-center gap-3 px-4 py-3.5 text-left transition-colors ${
                      isActive ? "bg-primary/8" : "hover:bg-secondary/60"
                    }`}
                  >
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      isActive ? "bg-primary/15" : "bg-secondary"
                    }`}>
                      <Icon size={15} className={isActive ? "text-primary" : "text-muted-foreground"} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm font-medium leading-tight ${isActive ? "text-primary" : "text-foreground"}`}>
                        {t.label}
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{t.description}</p>
                    </div>
                    <ChevronRight size={14} className={`shrink-0 ${isActive ? "text-primary" : "text-muted-foreground/30"}`} />
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <>
      {/* ── Mobile ── */}
      <div className="lg:hidden">
        {!showMobileContent ? (
          <div className="space-y-6">
            <div>
              <h1 className="text-xl font-semibold">Configuración</h1>
              <p className="text-sm text-muted-foreground mt-0.5">Gestión avanzada del sistema</p>
            </div>
            {renderMenu()}
          </div>
        ) : (
          <div className="space-y-5">
            <button
              onClick={() => setShowMobileContent(false)}
              className="flex items-center gap-0.5 text-primary text-sm font-medium -ml-1 hover:opacity-75 transition-opacity"
            >
              <ChevronLeft size={20} />
              Configuración
            </button>
            <div>
              <h2 className="text-xl font-semibold leading-tight">{activeTab.label}</h2>
              <p className="text-sm text-muted-foreground mt-0.5">{activeTab.description}</p>
            </div>
            <Component isSuperAdmin={isSuperAdmin} />
          </div>
        )}
      </div>

      {/* ── Desktop ── */}
      <div className="hidden lg:block space-y-6">
        <div>
          <h1 className="text-xl font-semibold">Configuración</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Gestión avanzada del sistema</p>
        </div>

        {/* Tab bar — same style as CrmBusiness */}
        <div className="overflow-x-auto" style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}>
          <div className="inline-flex items-center gap-0.5 bg-secondary/60 rounded-xl p-1 min-w-max">
            {visibleTabs.map(({ id, label, icon: Icon }) => {
              const active = activeTab.id === id;
              return (
                <button
                  key={id}
                  onClick={() => setSelectedId(id)}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
                    active
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon size={13} className="shrink-0" />
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Content */}
        <Component isSuperAdmin={isSuperAdmin} />
      </div>
    </>
  );
};

export default CrmSettings;
