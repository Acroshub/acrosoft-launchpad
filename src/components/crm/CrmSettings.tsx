import { useState, useMemo, useEffect, Fragment } from "react";
import { Activity, Loader2, Filter, Users, ChevronDown, ChevronRight, ChevronLeft, Search, X, Mail, ToggleLeft, ToggleRight, BellOff, CheckCircle2, AlertCircle, AlertTriangle, Clock, Send, UserCog, Bell, Bot, User, Store } from "lucide-react";
import { useLogs, useStaff, useReminders, useAdminAlertHistory, useResolveAdminAlert, type AdminAlert } from "@/hooks/useCrmData";
import { supabase } from "@/lib/supabase";
import { useAccountId, useStaffPermissions } from "@/hooks/useAuth";
import CrmMyAccount from "@/components/crm/CrmMyAccount";
import CrmBusiness from "@/components/crm/CrmBusiness";
import StaffTab from "@/components/crm/StaffTab";
import type { CrmLog, CrmReminder } from "@/lib/supabase";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import DateRangePicker, { type DateRange, getMaxDateRange, toDateKey } from "@/components/crm/DateRangePicker";
import { usePushSubscriptionStatus, useSubscribeToPush, useUnsubscribeFromPush, isPushSupported } from "@/hooks/usePushNotifications";

// ─── Logs Tab ─────────────────────────────────────────────────────────────────

const ACTION_STYLE: Record<string, string> = {
  create: "text-emerald-700 bg-emerald-100 dark:text-emerald-400 dark:bg-emerald-900/30",
  update: "text-blue-700 bg-blue-100 dark:text-blue-400 dark:bg-blue-900/30",
  delete: "text-red-700 bg-red-100 dark:text-red-400 dark:bg-red-900/30",
};

const ACTION_LABEL: Record<string, string> = {
  create: "Creado",
  update: "Actualizado",
  delete: "Eliminado",
};

const LogRow = ({
  log,
  isLast,
  ownerUserId,
  staffMap,
}: {
  log: CrmLog;
  isLast: boolean;
  ownerUserId: string | null;
  staffMap: Record<string, string>;
}) => {
  const [expanded, setExpanded] = useState(false);

  const isOwnerAction =
    !log.performed_by_user_id || log.performed_by_user_id === ownerUserId;
  const actorLabel = isOwnerAction
    ? "Dueño"
    : (staffMap[log.performed_by_user_id!] ?? "Staff");

  return (
    <div className={isLast ? "" : "border-b"}>
      <div className="px-5 py-3.5 flex items-center gap-3">
        <span
          className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wide shrink-0 ${
            ACTION_STYLE[log.action] ?? "text-muted-foreground bg-secondary"
          }`}
        >
          {ACTION_LABEL[log.action] ?? log.action}
        </span>

        {/* Actor badge */}
        <span
          className={`inline-flex items-center gap-1 text-[9px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${
            isOwnerAction
              ? "bg-primary/8 text-primary border-primary/20"
              : "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-900/20 dark:text-violet-400 dark:border-violet-800/40"
          }`}
          title={isOwnerAction ? "Acción del dueño" : `Staff: ${actorLabel}`}
        >
          {isOwnerAction ? null : <UserCog size={9} />}
          {actorLabel}
        </span>

        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate">{log.description ?? "—"}</p>
          <p className="text-[10px] text-muted-foreground mt-0.5 uppercase tracking-wide">
            {log.entity}
          </p>
        </div>

        <span className="text-[10px] text-muted-foreground shrink-0 tabular-nums">
          {new Date(log.created_at).toLocaleString("es-ES", {
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>

        <button
          onClick={() => setExpanded((v) => !v)}
          className="p-1 rounded-md text-muted-foreground/40 hover:text-muted-foreground hover:bg-secondary transition-colors shrink-0"
          title={expanded ? "Contraer" : "Expandir detalle"}
        >
          <ChevronDown size={14} className={`transition-transform ${expanded ? "rotate-180" : ""}`} />
        </button>
      </div>

      {expanded && (
        <div className="px-5 pb-4 pt-0 bg-secondary/30 border-t">
          <dl className="grid grid-cols-2 gap-x-8 gap-y-2 mt-3">
            <div>
              <dt className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-semibold">Acción</dt>
              <dd className="text-xs text-foreground mt-0.5">{ACTION_LABEL[log.action] ?? log.action}</dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-semibold">Realizado por</dt>
              <dd className="text-xs text-foreground mt-0.5">{actorLabel}</dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-semibold">Entidad</dt>
              <dd className="text-xs text-foreground mt-0.5">{log.entity}</dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-semibold">ID del registro</dt>
              <dd className="text-[10px] text-muted-foreground mt-0.5 font-mono truncate">{log.entity_id ?? "—"}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-semibold">Descripción</dt>
              <dd className="text-xs text-foreground mt-0.5">{log.description ?? "—"}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-semibold">Fecha y hora exacta</dt>
              <dd className="text-xs text-foreground mt-0.5">
                {new Date(log.created_at).toLocaleString("es-ES", {
                  weekday: "long", year: "numeric", month: "long",
                  day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
                })}
              </dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
};

const LOGS_PER_PAGE = 20;

const LogsTab = () => {
  const { data: logs = [], isLoading } = useLogs();
  const { data: staffList = [] } = useStaff();

  // Map staff_user_id → display name (name or email)
  const staffMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of staffList) {
      map[s.staff_user_id] = (s as any).name || s.email || "Staff";
    }
    return map;
  }, [staffList]);

  const ownerUserId = useAccountId();

  const [actionFilter, setActionFilter] = useState<"all" | "create" | "update" | "delete">("all");
  const [actorFilter, setActorFilter]   = useState<"all" | "owner" | "staff">("all");
  const [search, setSearch] = useState("");
  const [dateRange, setDateRange] = useState<DateRange>(getMaxDateRange);
  const [page, setPage] = useState(1);

  const isDefaultDateRange = (r: DateRange) => {
    const max = getMaxDateRange();
    return r.from.getTime() === max.from.getTime() && r.to.getTime() === max.to.getTime();
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    const dateFrom = toDateKey(dateRange.from);
    const dateTo   = toDateKey(dateRange.to);
    return logs.filter((l) => {
      if (actionFilter !== "all" && l.action !== actionFilter) return false;
      if (l.created_at < dateFrom) return false;
      if (l.created_at.slice(0, 10) > dateTo) return false;
      if (actorFilter === "owner") {
        if (l.performed_by_user_id && l.performed_by_user_id !== ownerUserId) return false;
      }
      if (actorFilter === "staff") {
        if (!l.performed_by_user_id || l.performed_by_user_id === ownerUserId) return false;
      }
      if (q) {
        const haystack = [l.description, l.entity, l.entity_id].join(" ").toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [logs, actionFilter, actorFilter, ownerUserId, search, dateRange]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / LOGS_PER_PAGE));
  const safePage   = Math.min(page, totalPages);
  const visible    = filtered.slice((safePage - 1) * LOGS_PER_PAGE, safePage * LOGS_PER_PAGE);

  const resetFilters = () => { setSearch(""); setDateRange(getMaxDateRange()); setActionFilter("all"); setActorFilter("all"); setPage(1); };
  const hasFilters = search || !isDefaultDateRange(dateRange) || actionFilter !== "all" || actorFilter !== "all";

  return (
    <div className="space-y-5">
      {/* ─── Filtros ─── */}
      <div className="space-y-3">
        {/* Buscador */}
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/50" />
          <Input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Buscar por descripción, entidad, ID..."
            className="h-9 pl-8 pr-8 text-base md:text-sm"
          />
          {search && (
            <button onClick={() => { setSearch(""); setPage(1); }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground/50 hover:text-muted-foreground">
              <X size={13} />
            </button>
          )}
        </div>

        {/* Acción + fechas */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground shrink-0">
            <Filter size={12} /> Acción:
          </div>
          {(["all", "create", "update", "delete"] as const).map((f) => (
            <button
              key={f}
              onClick={() => { setActionFilter(f); setPage(1); }}
              className={`text-xs font-semibold px-3 py-1 rounded-full border transition-all ${
                actionFilter === f
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border text-muted-foreground hover:text-foreground hover:border-primary/40"
              }`}
            >
              {f === "all" ? "Todos" : ACTION_LABEL[f]}
            </button>
          ))}
        </div>

        {/* Actor filter */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground shrink-0">
            <UserCog size={12} /> Actor:
          </div>
          {(["all", "owner", "staff"] as const).map((f) => (
            <button
              key={f}
              onClick={() => { setActorFilter(f); setPage(1); }}
              className={`text-xs font-semibold px-3 py-1 rounded-full border transition-all ${
                actorFilter === f
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border text-muted-foreground hover:text-foreground hover:border-primary/40"
              }`}
            >
              {f === "all" ? "Todos" : f === "owner" ? "Dueño" : "Staff"}
            </button>
          ))}

          <div className="flex items-center gap-1.5 ml-auto">
            <DateRangePicker value={dateRange} onChange={(r) => { setDateRange(r); setPage(1); }} />
            {hasFilters && (
              <button onClick={resetFilters}
                className="text-xs text-muted-foreground hover:text-foreground underline ml-1">
                Limpiar
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{filtered.length} {filtered.length === 1 ? "entrada" : "entradas"}</span>
          {totalPages > 1 && (
            <span>Página {safePage} de {totalPages}</span>
          )}
        </div>
      </div>

      {/* ─── Contenido ─── */}
      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 size={22} className="animate-spin text-muted-foreground" />
        </div>
      ) : visible.length === 0 ? (
        <div className="text-center py-20 bg-card border rounded-2xl">
          <Activity size={30} className="mx-auto text-muted-foreground/20 mb-3" />
          <p className="text-sm text-muted-foreground">
            {hasFilters ? "No hay entradas para estos filtros." : "No hay actividad registrada aún."}
          </p>
        </div>
      ) : (
        <>
          <div className="bg-card border rounded-2xl overflow-hidden">
            {visible.map((log, i) => (
              <LogRow
                key={log.id}
                log={log}
                isLast={i === visible.length - 1}
                ownerUserId={ownerUserId}
                staffMap={staffMap}
              />
            ))}
          </div>

          {/* ─── Paginación ─── */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-1 pt-1">
              <button
                disabled={safePage === 1}
                onClick={() => setPage(p => p - 1)}
                className="h-7 px-3 text-xs rounded-lg border text-muted-foreground hover:text-foreground hover:bg-secondary disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Anterior
              </button>

              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter(p => p === 1 || p === totalPages || Math.abs(p - safePage) <= 2)
                .reduce<(number | "…")[]>((acc, p, idx, arr) => {
                  if (idx > 0 && p - (arr[idx - 1] as number) > 1) acc.push("…");
                  acc.push(p);
                  return acc;
                }, [])
                .map((p, i) =>
                  p === "…" ? (
                    <span key={`ellipsis-${i}`} className="text-xs text-muted-foreground px-1">…</span>
                  ) : (
                    <button
                      key={p}
                      onClick={() => setPage(p as number)}
                      className={`w-7 h-7 rounded-lg text-xs font-medium transition-colors ${
                        safePage === p
                          ? "bg-primary text-primary-foreground"
                          : "border text-muted-foreground hover:text-foreground hover:bg-secondary"
                      }`}
                    >
                      {p}
                    </button>
                  )
                )}

              <button
                disabled={safePage === totalPages}
                onClick={() => setPage(p => p + 1)}
                className="h-7 px-3 text-xs rounded-lg border text-muted-foreground hover:text-foreground hover:bg-secondary disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Siguiente
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

// ─── Reminders Tab ───────────────────────────────────────────────────────────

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

// ─── Tab: Costos IA ──────────────────────────────────────────────────────────
type UsageRow = {
  user_id: string; business_name: string | null; email: string | null;
  // Filtrados por el rango de fecha seleccionado:
  total_calls: number; total_input: number; total_output: number;
  total_cache_read: number; total_cache_creation: number; total_cost: number;
  // Globales — TODO el historial, nunca afectados por el filtro de fecha:
  revenue_usd: number | null; revenue_has_data: boolean;
  margin_cost_usd: number; covered_by_admin_usd: number;
  is_admin_account: boolean;
};

// Desglose por función (`source`) y operación concreta (`category`)
type SourceRow = {
  source: string; category: string; total_calls: number;
  total_input: number; total_output: number;
  total_cache_read: number; total_cache_creation: number; total_cost: number;
};

const SOURCE_LABELS: Record<string, string> = {
  "ai-agent":              "Agente IA (WhatsApp)",
  "analyze-sales-pattern": "Aprendizaje de ventas",
  "manage-wa-templates":   "Plantillas de WhatsApp",
  "improve-label-hint":    "Etiquetas automáticas",
  "validate-flow-trigger": "Flujos: validación",
};

const CATEGORY_LABELS: Record<string, { label: string; desc: string }> = {
  respuesta_texto:       { label: "Responder mensajes de texto", desc: "Genera la respuesta al cliente" },
  respuesta_media:       { label: "Analizar imágenes y PDFs",    desc: "Visión + detección de comprobantes de pago" },
  agendamiento:          { label: "Agendar citas",               desc: "Respuesta con acceso al calendario" },
  deteccion_intencion:   { label: "Detectar intención",          desc: "Decide si el mensaje dispara un flujo" },
  personalizacion_flujo: { label: "Personalizar flujos",         desc: "Reescribe cada paso con contexto" },
  etiquetado_flujo:      { label: "Etiquetar en flujos",         desc: "Aplica etiquetas automáticas cuando responde un flujo" },
  aprendizaje_ventas:    { label: "Aprender de ventas",          desc: "Resume el patrón de ventas exitosas" },
  plantillas_whatsapp:   { label: "Reescribir plantillas",       desc: "Adapta plantillas para aprobación de Meta" },
  hints_etiquetas:       { label: "Mejorar hints",               desc: "Reescribe las reglas de etiquetado" },
  validacion_triggers:   { label: "Validar triggers",            desc: "Comprueba que un trigger sea detectable" },
  historico_sin_clasificar: { label: "Sin clasificar (histórico)", desc: "Registrado antes de que existieran las categorías" },
};

// Costo que hubiera tenido SIN caching (todos los tokens al precio normal de entrada).
// Precios de Haiku 4.5, el modelo del agente IA (USD por millón de tokens).
const costWithoutCache = (r: UsageRow) => {
  const allInput = Number(r.total_input) + Number(r.total_cache_read) + Number(r.total_cache_creation);
  return (allInput * 1.0 + Number(r.total_output) * 5.0) / 1_000_000;
};

// Margen = (ingreso TOTAL histórico del cliente − costo TOTAL histórico de IA
// de esa cuenta) / ingreso. Global a propósito — nunca usa total_cost (que sí
// respeta el filtro de fecha de la tabla): el margen responde "en toda la
// relación con este cliente, ¿estoy ganando o perdiendo?", no "¿y esta semana?".
// Colores: ≥50% verde, 10-50% amarillo, ≤10% (incluye 0 y negativo) rojo.
// Sin registro de pago → se trata como 0% de margen, en rojo: ese costo de IA
// no lo está cubriendo ningún cliente, lo está cubriendo Acrosoft directamente.
// Esto incluye la propia cuenta del admin (Acros Software LLC): no tiene
// ingreso porque no es un cliente, así que cae en el mismo 0% que cualquier
// cuenta sin pago — su costo también es dinero real que sale del bolsillo.
const RED = "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400";
function marginInfo(r: UsageRow): { pct: number; label: string; classes: string; noPayment: boolean } {
  if (!r.revenue_has_data || !r.revenue_usd) {
    return { pct: 0, label: "0%", classes: RED, noPayment: true };
  }
  const pct = ((r.revenue_usd - r.margin_cost_usd) / r.revenue_usd) * 100;
  if (pct >= 50) return { pct, label: `${pct.toFixed(0)}%`, classes: "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400", noPayment: false };
  if (pct >= 10) return { pct, label: `${pct.toFixed(0)}%`, classes: "bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400", noPayment: false };
  return { pct, label: `${pct.toFixed(0)}%`, classes: RED, noPayment: false };
}

const IACostosTab = () => {
  const [range, setRange] = useState<DateRange>(() => {
    const to = new Date();
    const from = new Date(to.getFullYear(), to.getMonth(), 1);
    return { from, to };
  });
  const [rows, setRows] = useState<UsageRow[]>([]);
  const [sourceRows, setSourceRows] = useState<SourceRow[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const from = range.from.toISOString();
    const to = range.to.toISOString();
    setLoading(true);
    Promise.all([
      supabase.rpc("get_ai_usage_by_account", { p_from: from, p_to: to }),
      supabase.rpc("get_ai_usage_by_source",  { p_from: from, p_to: to }),
    ]).then(([byAccount, bySource]) => {
      if (!byAccount.error && byAccount.data) setRows(byAccount.data as UsageRow[]);
      if (!bySource.error  && bySource.data)  setSourceRows(bySource.data as SourceRow[]);
      setLoading(false);
    });
  }, [range]);

  const totals = rows.reduce(
    (acc, r) => ({
      calls:       acc.calls       + Number(r.total_calls),
      costReal:    acc.costReal    + Number(r.total_cost),
      costWithout: acc.costWithout + costWithoutCache(r),
      revenue:     acc.revenue     + (!r.is_admin_account && r.revenue_has_data ? Number(r.revenue_usd) : 0),
      marginCost:  acc.marginCost  + (!r.is_admin_account && r.revenue_has_data ? r.margin_cost_usd : 0),
      // covered_by_admin_usd es global (histórico completo), sin filtrar por
      // fecha. Incluye la propia cuenta del admin (Acros): no es un cliente
      // subsidiado, pero sigue siendo dinero real que sale de su bolsillo.
      coveredByMe: acc.coveredByMe + Number(r.covered_by_admin_usd),
    }),
    { calls: 0, costReal: 0, costWithout: 0, revenue: 0, marginCost: 0, coveredByMe: 0 }
  );
  const totalSaved   = totals.costWithout - totals.costReal;
  const totalSavedPct = totals.costWithout > 0 ? (totalSaved / totals.costWithout) * 100 : 0;
  // Global, igual que por fila: usa el costo histórico total (marginCost), no
  // el costo filtrado por fecha (costReal).
  const totalMarginPct = totals.revenue > 0 ? ((totals.revenue - totals.marginCost) / totals.revenue) * 100 : null;

  const fmtUsd  = (n: number) => `$${n.toFixed(4)}`;
  const fmtPct  = (n: number) => `${n.toFixed(1)}%`;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h3 className="font-semibold">Costos de IA por cuenta</h3>
        <DateRangePicker value={range} onChange={setRange} />
      </div>

      {/* KPI cards resumen */}
      {!loading && rows.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="border rounded-xl p-4">
            <p className="text-xs text-muted-foreground mb-1">Llamadas <span className="opacity-60">(filtro)</span></p>
            <p className="text-xl font-semibold">{totals.calls.toLocaleString("es-MX")}</p>
          </div>
          <div className="border rounded-xl p-4">
            <p className="text-xs text-muted-foreground mb-1">Costo real <span className="opacity-60">(filtro)</span></p>
            <p className="text-xl font-semibold">{fmtUsd(totals.costReal)}</p>
          </div>
          <div className="border rounded-xl p-4">
            <p className="text-xs text-muted-foreground mb-1">Ingreso <span className="opacity-60">(global)</span></p>
            <p className="text-xl font-semibold">{fmtUsd(totals.revenue)}</p>
          </div>
          <div className={`border rounded-xl p-4 ${totalMarginPct === null ? "" :
            totalMarginPct >= 50 ? "border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-900/10" :
            totalMarginPct >= 10 ? "border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-900/10" :
            "border-red-200 dark:border-red-800 bg-red-50/50 dark:bg-red-900/10"}`}>
            <p className="text-xs text-muted-foreground mb-1">Margen <span className="opacity-60">(global)</span></p>
            <p className={`text-xl font-semibold ${totalMarginPct === null ? "text-muted-foreground" :
              totalMarginPct >= 50 ? "text-emerald-600" : totalMarginPct >= 10 ? "text-amber-600" : "text-red-600"}`}>
              {totalMarginPct === null ? "—" : fmtPct(totalMarginPct)}
            </p>
          </div>
          <div className={`border rounded-xl p-4 ${totals.coveredByMe > 0 ? "border-red-200 dark:border-red-800 bg-red-50/50 dark:bg-red-900/10" : "border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-900/10"}`}>
            <p className="text-xs text-muted-foreground mb-1">Lo cubres tú <span className="opacity-60">(global)</span></p>
            <p className={`text-xl font-semibold ${totals.coveredByMe > 0 ? "text-red-600" : "text-emerald-600"}`}>
              {fmtUsd(totals.coveredByMe)}
            </p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-muted-foreground text-sm py-8 justify-center">
          <Loader2 className="w-4 h-4 animate-spin" /> Cargando...
        </div>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">Sin datos para este rango de fechas.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="text-left px-3 py-1 font-medium" colSpan={2} />
                <th className="text-center px-3 py-1 font-semibold text-[10px] uppercase tracking-wide text-muted-foreground border-l-2 border-border" colSpan={2}>
                  Global — todo el historial
                </th>
                <th className="text-center px-3 py-1 font-semibold text-[10px] uppercase tracking-wide text-muted-foreground border-l-2 border-border" colSpan={3}>
                  Filtrado por fecha
                </th>
              </tr>
              <tr>
                <th className="text-left px-3 py-2 font-medium">Negocio</th>
                <th className="text-left px-3 py-2 font-medium">Email</th>
                <th className="text-right px-3 py-2 font-medium border-l-2 border-border">Ingreso (USD)</th>
                <th className="text-right px-3 py-2 font-medium">Margen</th>
                <th className="text-right px-3 py-2 font-medium border-l-2 border-border">Llamadas</th>
                <th className="text-right px-3 py-2 font-medium">Costo real</th>
                <th className="text-right px-3 py-2 font-medium text-emerald-600">Ahorro caché</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map(r => {
                const cost    = Number(r.total_cost);
                const without = costWithoutCache(r);
                const saved   = without - cost;
                const margin  = marginInfo(r);
                return (
                  <tr key={r.user_id} className={margin.pct < 10 ? "bg-red-50/50 dark:bg-red-900/10" : "hover:bg-muted/30"}>
                    <td className="px-3 py-2 font-medium">
                      {r.business_name ?? <span className="text-muted-foreground italic">Sin nombre</span>}
                      {r.is_admin_account && <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">(tú)</span>}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground text-xs">{r.email ?? "—"}</td>
                    <td className="px-3 py-2 text-right border-l-2 border-border">
                      {r.revenue_has_data ? fmtUsd(Number(r.revenue_usd)) : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <span className={`inline-block text-xs font-semibold px-1.5 py-0.5 rounded-full ${margin.classes}`}>
                        {margin.label}
                      </span>
                      {margin.noPayment && <p className="text-[10px] text-red-500 mt-0.5">lo cubres tú</p>}
                    </td>
                    <td className="px-3 py-2 text-right border-l-2 border-border">{Number(r.total_calls).toLocaleString("es-MX")}</td>
                    <td className="px-3 py-2 text-right font-medium">{fmtUsd(cost)}</td>
                    <td className="px-3 py-2 text-right font-semibold text-emerald-600">{saved > 0 ? fmtUsd(saved) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-muted/50 font-semibold border-t-2">
              <tr>
                <td className="px-3 py-2" colSpan={2}>Total</td>
                <td className="px-3 py-2 text-right border-l-2 border-border">{fmtUsd(totals.revenue)}</td>
                <td className="px-3 py-2 text-right">
                  {totalMarginPct === null ? "—" : fmtPct(totalMarginPct)}
                </td>
                <td className="px-3 py-2 text-right border-l-2 border-border">{totals.calls.toLocaleString("es-MX")}</td>
                <td className="px-3 py-2 text-right">{fmtUsd(totals.costReal)}</td>
                <td className="px-3 py-2 text-right text-emerald-600">
                  {fmtUsd(totalSaved)} <span className="font-normal">({fmtPct(totalSavedPct)})</span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {!loading && sourceRows.length > 0 && (() => {
        // Agrupar categorías bajo su función, ambas ordenadas por costo desc.
        const byFn = new Map<string, SourceRow[]>();
        for (const r of sourceRows) {
          if (!byFn.has(r.source)) byFn.set(r.source, []);
          byFn.get(r.source)!.push(r);
        }
        const groups = [...byFn.entries()]
          .map(([source, cats]) => ({
            source,
            cats: [...cats].sort((a, b) => Number(b.total_cost) - Number(a.total_cost)),
            calls: cats.reduce((n, c) => n + Number(c.total_calls), 0),
            cost:  cats.reduce((n, c) => n + Number(c.total_cost), 0),
          }))
          .sort((a, b) => b.cost - a.cost);
        const grandTotal = groups.reduce((n, g) => n + g.cost, 0);

        return (
          <div className="space-y-2 pt-2">
            <h4 className="font-semibold text-sm">Consumo por función</h4>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="text-left px-3 py-2 font-medium">Función / operación</th>
                    <th className="text-right px-3 py-2 font-medium">Llamadas</th>
                    <th className="text-right px-3 py-2 font-medium">Entrada</th>
                    <th className="text-right px-3 py-2 font-medium">Salida</th>
                    <th className="text-right px-3 py-2 font-medium">Caché (lee/escribe)</th>
                    <th className="text-right px-3 py-2 font-medium">Costo</th>
                    <th className="text-right px-3 py-2 font-medium">% del total</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {groups.map(g => (
                    <Fragment key={g.source}>
                      <tr className="bg-muted/30 font-semibold">
                        <td className="px-3 py-2">{SOURCE_LABELS[g.source] ?? g.source}</td>
                        <td className="px-3 py-2 text-right">{g.calls.toLocaleString("es-MX")}</td>
                        <td className="px-3 py-2" colSpan={3} />
                        <td className="px-3 py-2 text-right">{fmtUsd(g.cost)}</td>
                        <td className="px-3 py-2 text-right">
                          {grandTotal > 0 ? fmtPct((g.cost / grandTotal) * 100) : "—"}
                        </td>
                      </tr>
                      {g.cats.map(c => {
                        const meta = CATEGORY_LABELS[c.category];
                        return (
                          <tr key={`${c.source}-${c.category}`} className="hover:bg-muted/20">
                            <td className="px-3 py-2 pl-8">
                              <span>{meta?.label ?? c.category}</span>
                              {meta && <p className="text-xs text-muted-foreground">{meta.desc}</p>}
                            </td>
                            <td className="px-3 py-2 text-right">{Number(c.total_calls).toLocaleString("es-MX")}</td>
                            <td className="px-3 py-2 text-right text-muted-foreground">{Number(c.total_input).toLocaleString("es-MX")}</td>
                            <td className="px-3 py-2 text-right text-muted-foreground">{Number(c.total_output).toLocaleString("es-MX")}</td>
                            <td className="px-3 py-2 text-right text-muted-foreground text-xs">
                              {Number(c.total_cache_read).toLocaleString("es-MX")} / {Number(c.total_cache_creation).toLocaleString("es-MX")}
                            </td>
                            <td className="px-3 py-2 text-right font-medium">{fmtUsd(Number(c.total_cost))}</td>
                            <td className="px-3 py-2 text-right text-muted-foreground">
                              {grandTotal > 0 ? fmtPct((Number(c.total_cost) / grandTotal) * 100) : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">
              Enviar y recibir mensajes de WhatsApp no consume tokens: el gasto ocurre solo cuando la IA genera o analiza contenido.
            </p>
          </div>
        );
      })()}

      <p className="text-xs text-muted-foreground">
        "Sin caching" = costo hipotético si todos los tokens se cobraran al precio normal ($1.00/M entrada). El ahorro refleja el beneficio real del prompt caching.
        <br />
"Ingreso" y "Margen" son globales: suman TODOS los pagos históricos del negocio (crm_sales, convertidos a USD con crm_fx_rates) contra su costo de IA histórico completo — el filtro de fecha de arriba nunca los afecta. Solo "Llamadas", "Costo real" y "Ahorro caché" respetan el filtro. Sin registro de pago = margen 0% en rojo, y ese costo cuenta en "Lo cubres tú". "Acros Software LLC (tú)" es tu propia cuenta — no tiene margen aplicable (no eres tu propio cliente), pero su costo de IA sí suma en "Lo cubres tú": sigue siendo gasto real tuyo.
      </p>
    </div>
  );
};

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
type TabId = "cuenta" | "negocio" | "logs" | "staff" | "reminders" | "saas" | "ia_costos" | "notificaciones" | "alertas";

// ─── Notificaciones Críticas (admin) ──────────────────────────────────────────
// Lo que se envía por push queda también aquí. Nace del incidente del 16/08:
// el webhook estuvo 21h sin guardar mensajes y nadie se enteró porque no había
// dónde mirar. wa-health-check comprueba cada 5 minutos y escribe aquí.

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
  const { data: alertas = [], isLoading } = useAdminAlertHistory();
  const resolver = useResolveAdminAlert();

  const abiertas  = alertas.filter(a => !a.resolved_at);
  const resueltas = alertas.filter(a => a.resolved_at);

  const Tarjeta = ({ a }: { a: AdminAlert }) => {
    const resuelta = !!a.resolved_at;
    const critica  = a.severity === "critical";
    const titulo   = a.title ?? ALERT_FALLBACK_TITLES[a.type] ?? a.type;
    return (
      <div className={`rounded-2xl border p-4 ${
        resuelta ? "border-border bg-card opacity-70"
        : critica ? "border-destructive/40 bg-destructive/5"
        : "border-amber-500/40 bg-amber-500/5"
      }`}>
        <div className="flex items-start gap-3">
          <span className="text-base leading-none mt-0.5 shrink-0">
            {resuelta ? "🟢" : critica ? "🔴" : "🟠"}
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
              {resuelta
                ? `Empezó ${tiempoRelativo(a.created_at)} · resuelto ${tiempoRelativo(a.resolved_at!)}`
                : `Empezó ${tiempoRelativo(a.created_at)} · última vez ${tiempoRelativo(a.last_occurred_at)}`}
            </p>
          </div>
          {!resuelta && (
            <button
              onClick={() => resolver.mutate(a.id)}
              disabled={resolver.isPending}
              title="Marcar como resuelta"
              className="text-[10px] px-2.5 py-1 rounded-lg border border-border text-muted-foreground hover:bg-secondary transition-colors shrink-0"
            >
              Cerrar
            </button>
          )}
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

      {resueltas.length > 0 && (
        <div className="space-y-2">
          <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/40">
            Historial
          </p>
          {resueltas.map(a => <Tarjeta key={a.id} a={a} />)}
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
  { id: "logs",          label: "Logs",              description: "Historial de actividad",     icon: Activity,      group: "Sistema",      adminOnly: true,  saasClientVisible: true,   Component: LogsTab             },
  { id: "ia_costos",     label: "Costos IA",         description: "Uso y costo del agente IA",  icon: Bot,           group: "Sistema",      adminOnly: true,                           Component: IACostosTab         },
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
