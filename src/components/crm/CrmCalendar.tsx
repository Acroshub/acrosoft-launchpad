import { useState, useMemo, useCallback, useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import { ChevronLeft, ChevronRight, CalendarDays, Clock, User, Plus, Settings, ChevronDown, Pencil, Trash2, Coffee, Loader2, ClipboardList, X, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import CrmCalendarConfig from "./CrmCalendarConfig";
import OnboardingDocButton from "./OnboardingDocButton";
import { useAppointments, useCreateAppointment, useUpdateAppointment, useDeleteAppointment, useBlockedSlots, useCreateBlockedSlot, useUpdateBlockedSlot, useDeleteBlockedSlot, useContacts, useCalendars, useForms, useCreateForm, useUpdateCalendarConfig, useGoogleEvents } from "@/hooks/useCrmData";
import { supabase } from "@/lib/supabase";
import type { CrmGoogleEvent } from "@/lib/supabase";
import { useStaffPermissions } from "@/hooks/useAuth";
import type { CrmCalendarConfig as CalendarData } from "@/lib/supabase";
import type { WeeklySchedule } from "@/components/shared/WeeklySchedulePicker";
import { toast } from "sonner";
import DeleteConfirmDialog from "@/components/shared/DeleteConfirmDialog";
import { DayView, WeekView, MonthView, MobileMonthStrip, getAvatarColor, formatBlockRange, isSlotBlockedAt, startOfWeek, sameDay, dateKey, statusStyles, DAYS_ES, MONTHS_ES, availabilityHourRange, minutesForInterval, isSlotAvailable } from "./calendarViews";
import type { ViewMode, BlockedSlot } from "./calendarViews";
import AppointmentDataText from "./AppointmentDataText";
import { appointmentAnswers, buildAppointmentText } from "../../../supabase/functions/_shared/appointment-answers";

// Contacts, appointments, and blocked slots are now loaded from Supabase hooks
const today = new Date();
const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;


// ─── Slot Dialog (two-tab: Agendar / Reservar) ───────────────

interface SlotDialogProps {
  newAppt: { open: boolean; date: string; hour: number; minute: number; contactId: string; notes: string; service: string } | null;
  contacts: any[];
  onClose: () => void;
  onChangeAppt: (patch: Partial<{ date: string; hour: number; minute: number; contactId: string; notes: string; service: string }>) => void;
  onSaveAppt: () => Promise<void>;
  onSaveBlock: (payload: { type: "hours" | "fullday" | "range"; date: string; startHour: number; startMinute: number; endHour: number; endMinute: number; reason: string }) => Promise<void>;
  isSavingAppt: boolean;
  isSavingBlock: boolean;
  apptMinuteOptions: number[];
  apptHourOptions: number[];
}


const SlotDialog = ({ newAppt, contacts, onClose, onChangeAppt, onSaveAppt, onSaveBlock, isSavingAppt, isSavingBlock, apptMinuteOptions, apptHourOptions }: SlotDialogProps) => {
  const [slotTab, setSlotTab] = useState<"appt" | "block">("appt");
  const [blockType, setBlockType]       = useState<"hours" | "fullday">("hours");
  const [blockReason, setBlockReason]   = useState("");
  const [blockEndHour, setBlockEndHour] = useState((newAppt?.hour ?? 12) + 1);
  const [blockEndMinute, setBlockEndMinute] = useState(0);
  const [contactSearch, setContactSearch] = useState("");
  const [contactPickerOpen, setContactPickerOpen] = useState(false);

  if (!newAppt) return null;

  const canSave = !!newAppt.contactId && !!newAppt.date && newAppt.hour >= 0;

  const selectedContact = contacts.find(c => c.id === newAppt.contactId);
  const filteredContacts = contactSearch.trim().length > 0
    ? contacts.filter(c => {
        const q = contactSearch.toLowerCase();
        return c.name?.toLowerCase().includes(q) || c.email?.toLowerCase().includes(q) || c.phone?.toLowerCase().includes(q);
      }).slice(0, 8)
    : [];

  const handleSaveBlock = () =>
    onSaveBlock({
      type: blockType,
      date: newAppt.date,
      startHour: newAppt.hour,
      startMinute: newAppt.minute ?? 0,
      endHour: blockEndHour,
      endMinute: blockEndMinute,
      reason: blockReason,
    });

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {slotTab === "appt" ? "Nueva cita" : "Reservar tiempo"}
        </DialogTitle>
        <DialogDescription>
          {slotTab === "appt"
            ? `${newAppt.date} · ${String(newAppt.hour).padStart(2, "0")}:${String(newAppt.minute).padStart(2, "0")}`
            : "Bloquea este horario. No se aceptarán citas en este espacio."}
        </DialogDescription>
      </DialogHeader>

      {/* Tab switcher */}
      <div className="flex border rounded-xl overflow-hidden h-9 -mt-1">
        <button
          onClick={() => setSlotTab("appt")}
          className={`flex-1 text-xs font-semibold transition-all ${slotTab === "appt" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary/50"}`}
        >
          Agendar cita
        </button>
        <button
          onClick={() => setSlotTab("block")}
          className={`flex-1 text-xs font-semibold border-l transition-all ${slotTab === "block" ? "bg-amber-500 text-white" : "text-muted-foreground hover:bg-secondary/50"}`}
        >
          Reservar tiempo
        </button>
      </div>

      {slotTab === "appt" ? (
        <div className="space-y-4 py-1">
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Contacto <span className="text-destructive">*</span></label>
            {selectedContact && !contactPickerOpen ? (
              /* Selected state — show pill + change button */
              <div className="flex items-center gap-2 p-2 rounded-xl border bg-primary/5 border-primary/20">
                <div className="w-8 h-8 rounded-full bg-primary/15 flex items-center justify-center text-xs font-bold text-primary shrink-0">
                  {selectedContact.name?.charAt(0).toUpperCase() ?? "?"}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate leading-tight">{selectedContact.name}</p>
                  {selectedContact.email && <p className="text-[11px] text-muted-foreground truncate">{selectedContact.email}</p>}
                </div>
                <button
                  onClick={() => { setContactPickerOpen(true); setContactSearch(""); }}
                  className="text-[11px] text-primary font-semibold px-2 py-1 rounded-lg hover:bg-primary/10 transition-colors shrink-0"
                >
                  Cambiar
                </button>
              </div>
            ) : (
              /* Picker state — search + scrollable list */
              <div className="border rounded-xl overflow-hidden bg-background">
                <div className="flex items-center gap-2 px-3 py-2 border-b bg-secondary/30">
                  <Search size={13} className="text-muted-foreground shrink-0" />
                  <input
                    autoFocus
                    value={contactSearch}
                    onChange={e => setContactSearch(e.target.value)}
                    placeholder="Buscar por nombre, email o teléfono..."
                    className="flex-1 text-base md:text-sm bg-transparent outline-none placeholder:text-muted-foreground/60"
                  />
                  {contactSearch && (
                    <button onClick={() => setContactSearch("")} className="text-muted-foreground hover:text-foreground transition-colors">
                      <X size={13} />
                    </button>
                  )}
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-border/50">
                  {contactSearch.trim().length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-5">Escribe para buscar un contacto</p>
                  ) : filteredContacts.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-5">Sin resultados</p>
                  ) : filteredContacts.map(c => (
                    <button
                      key={c.id}
                      onClick={() => { onChangeAppt({ contactId: c.id }); setContactPickerOpen(false); setContactSearch(""); }}
                      className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-secondary/50 transition-colors text-left"
                    >
                      <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary shrink-0">
                        {c.name?.charAt(0).toUpperCase() ?? "?"}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate leading-tight">{c.name}</p>
                        {c.email && <p className="text-[11px] text-muted-foreground truncate">{c.email}</p>}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Fecha <span className="text-destructive">*</span></label>
              <Input type="date" value={newAppt.date} onChange={(e) => onChangeAppt({ date: e.target.value })} className="h-9 text-base md:text-sm" />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Hora <span className="text-destructive">*</span></label>
              <div className="relative">
                <select value={newAppt.hour} onChange={(e) => onChangeAppt({ hour: Number(e.target.value) })} className="w-full h-9 rounded-lg border bg-background text-base md:text-sm pl-3 pr-8 appearance-none focus:outline-none focus:ring-1 focus:ring-primary">
                  {apptHourOptions.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}</option>)}
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Min.</label>
              <div className="relative">
                <select value={newAppt.minute} onChange={(e) => onChangeAppt({ minute: Number(e.target.value) })} className="w-full h-9 rounded-lg border bg-background text-base md:text-sm pl-3 pr-8 appearance-none focus:outline-none focus:ring-1 focus:ring-primary">
                  {apptMinuteOptions.map((m) => <option key={m} value={m}>{String(m).padStart(2, "0")}</option>)}
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-muted-foreground">Notas <span className="text-xs font-normal">(opcional)</span></label>
            <textarea
              value={newAppt.notes}
              onChange={(e) => onChangeAppt({ notes: e.target.value })}
              placeholder="Motivo de la cita, instrucciones especiales..."
              rows={3}
              className="w-full rounded-lg border bg-background text-base md:text-sm px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={onClose} className="h-9">Cancelar</Button>
            <Button disabled={!canSave || isSavingAppt} onClick={onSaveAppt} className="h-9">
              {isSavingAppt ? <Loader2 size={14} className="animate-spin mr-1.5" /> : null}
              Agendar cita
            </Button>
          </DialogFooter>
        </div>
      ) : (
        <div className="space-y-4 py-1">
          <div className="space-y-2">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tipo de reserva</label>
            <div className="flex border rounded-xl overflow-hidden h-9">
              {(["hours", "fullday"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setBlockType(t)}
                  className={`flex-1 text-xs font-semibold transition-all ${
                    blockType === t ? "bg-amber-500 text-white" : "bg-card text-muted-foreground hover:bg-secondary/50"
                  } ${t !== "hours" ? "border-l" : ""}`}
                >
                  {t === "hours" ? "Horas" : "Día completo"}
                </button>
              ))}
            </div>
          </div>

          {blockType === "hours" && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Fecha</label>
                <Input type="date" value={newAppt.date} onChange={(e) => onChangeAppt({ date: e.target.value })} className="h-9 text-base md:text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Desde</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="relative">
                      <select value={newAppt.hour} onChange={(e) => onChangeAppt({ hour: Number(e.target.value) })} className="w-full h-9 rounded-lg border bg-background text-base md:text-sm pl-3 pr-7 appearance-none focus:outline-none focus:ring-1 focus:ring-amber-400/50">
                        {apptHourOptions.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}</option>)}
                      </select>
                      <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                    </div>
                    <div className="relative">
                      <select value={newAppt.minute ?? 0} onChange={(e) => onChangeAppt({ minute: Number(e.target.value) })} className="w-full h-9 rounded-lg border bg-background text-base md:text-sm pl-3 pr-7 appearance-none focus:outline-none focus:ring-1 focus:ring-amber-400/50">
                        {apptMinuteOptions.map((m) => <option key={m} value={m}>{String(m).padStart(2, "0")}</option>)}
                      </select>
                      <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                    </div>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Hasta</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="relative">
                      <select value={blockEndHour} onChange={(e) => setBlockEndHour(Number(e.target.value))} className="w-full h-9 rounded-lg border bg-background text-base md:text-sm pl-3 pr-7 appearance-none focus:outline-none focus:ring-1 focus:ring-amber-400/50">
                        {apptHourOptions.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}</option>)}
                      </select>
                      <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                    </div>
                    <div className="relative">
                      <select value={blockEndMinute} onChange={(e) => setBlockEndMinute(Number(e.target.value))} className="w-full h-9 rounded-lg border bg-background text-base md:text-sm pl-3 pr-7 appearance-none focus:outline-none focus:ring-1 focus:ring-amber-400/50">
                        {apptMinuteOptions.map((m) => <option key={m} value={m}>{String(m).padStart(2, "0")}</option>)}
                      </select>
                      <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {blockType === "fullday" && (
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Fecha a bloquear</label>
              <Input type="date" value={newAppt.date} onChange={(e) => onChangeAppt({ date: e.target.value })} className="h-9 text-base md:text-sm" />
            </div>
          )}

<div className="space-y-1.5">
            <label className="text-sm font-medium text-muted-foreground">Motivo <span className="text-xs font-normal">(opcional)</span></label>
            <Input value={blockReason} onChange={(e) => setBlockReason(e.target.value)} placeholder="Ej: Reunión interna, vacaciones..." className="h-9 text-base md:text-sm" />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={onClose} className="h-9">Cancelar</Button>
            <Button disabled={isSavingBlock} onClick={handleSaveBlock} className="h-9 bg-amber-500 hover:bg-amber-600 text-white">
              {isSavingBlock ? <Loader2 size={14} className="animate-spin mr-1.5" /> : <Coffee size={14} className="mr-1.5" />}
              Reservar tiempo
            </Button>
          </DialogFooter>
        </div>
      )}
    </>
  );
};

// ─── Sub-views ───────────────────────────────────────────────

// ─── Block Detail Panel ───────────────────────────────────────

const BLOCK_TYPE_LABEL: Record<string, string> = {
  hours:   "Horas específicas",
  fullday: "Día completo",
  range:   "Rango de días",
};

const BlockDetailPanel = ({
  block, canEdit, onEdit, onDelete,
}: { block: BlockedSlot; canEdit: boolean; onEdit: () => void; onDelete: () => void }) => {
  const rows: [string, string][] = [];
  rows.push(["Tipo", BLOCK_TYPE_LABEL[block.type] ?? block.type]);
  if (block.type === "hours" && block.date)  rows.push(["Fecha", block.date]);
  if (block.type === "fullday" && block.date) rows.push(["Fecha", block.date]);
  if (block.type === "range")  rows.push(["Período", `${block.startDate ?? "—"} → ${block.endDate ?? "—"}`]);
  if (block.type === "hours" && block.startHour != null && block.endHour != null) {
    const sh = `${String(block.startHour).padStart(2,"0")}:${String(block.startMinute ?? 0).padStart(2,"0")}`;
    const eh = `${String(block.endHour).padStart(2,"0")}:${String(block.endMinute ?? 0).padStart(2,"0")}`;
    rows.push(["Horario", `${sh} – ${eh}`]);
  }
  if (block.reason) rows.push(["Motivo", block.reason]);

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-xl bg-amber-100 dark:bg-amber-900/40 flex items-center justify-center shrink-0">
          <Coffee size={18} className="text-amber-600 dark:text-amber-400" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm">{block.reason || "Tiempo reservado"}</p>
          <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">{BLOCK_TYPE_LABEL[block.type]}</p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              onClick={onEdit}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
              title="Editar bloqueo"
            >
              <Pencil size={14} />
            </button>
            <button
              onClick={onDelete}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
              title="Eliminar bloqueo"
            >
              <Trash2 size={14} />
            </button>
          </div>
        )}
      </div>
      <div className="space-y-3 text-sm">
        {rows.map(([label, value]) => (
          <div key={label}>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-medium">{label}</p>
            <p className="font-medium mt-0.5 text-sm">{value}</p>
          </div>
        ))}
      </div>
    </div>
  );
};

// ─── Avatar color helper (igual que CrmContacts) ─────────────

// ─── Main Component ───────────────────────────────────────────

const CrmCalendar = ({ onNavigateToContact }: { onNavigateToContact?: (contactId: string) => void }) => {
  // ─── Supabase hooks ───
  const { allowedIds, canItem, can } = useStaffPermissions();
  const { data: allCalendars = [], isLoading: loadingConfig, isFetching: fetchingConfig, refetch: refetchCalendars } = useCalendars();
  const allowedCalendarIds = allowedIds("calendarios");
  const calendars = allowedCalendarIds
    ? allCalendars.filter(c => allowedCalendarIds.includes(c.id))
    : allCalendars;
  const { data: forms = [], isLoading: loadingForms } = useForms();
  const createForm    = useCreateForm();
  const updateConfig  = useUpdateCalendarConfig();
  const { data: contacts = [] } = useContacts();

  // Which calendar is selected — declared early so hooks below can use it
  const [selectedCalendarId, setSelectedCalendarIdState] = useState<string | null>(() =>
    localStorage.getItem("crm_selected_calendar_id")
  );
  const handleSelectCalendar = useCallback((id: string | null) => {
    setSelectedCalendarIdState(id);
    if (id) localStorage.setItem("crm_selected_calendar_id", id);
    else    localStorage.removeItem("crm_selected_calendar_id");
  }, []);
  const selectedCalendar = calendars.find((c) => c.id === selectedCalendarId) ?? calendars[0] ?? null;
  const canEditCalendar = selectedCalendar ? canItem("calendarios", selectedCalendar.id, "edit") : false;
  // «Ver» un calendario no da acceso a su configuración: solo quien puede editarlo o crear calendarios.
  const canCreateCalendar = can("calendarios", "create");

  // Clean up stale localStorage id if the calendar was deleted elsewhere.
  // Skip while the query is refetching — otherwise a freshly-created calendar
  // (set via onCreated before the invalidation resolves) gets wiped.
  useEffect(() => {
    if (fetchingConfig) return;
    if (!selectedCalendarId || calendars.length === 0) return;
    if (!calendars.some((c) => c.id === selectedCalendarId)) {
      handleSelectCalendar(null);
    }
  }, [selectedCalendarId, calendars, fetchingConfig, handleSelectCalendar]);

  const { data: rawAppointments = [], isLoading: loadingAppts } = useAppointments(selectedCalendar?.id);
  const { data: rawBlocked = [], isLoading: loadingBlocked } = useBlockedSlots(selectedCalendar?.id);
  const { data: googleEvents = [] } = useGoogleEvents(selectedCalendar?.id);
  const createAppointment = useCreateAppointment();
  const updateAppointment = useUpdateAppointment();
  const deleteAppointment = useDeleteAppointment();
  const createBlockedSlot = useCreateBlockedSlot();
  const updateBlockedSlotMut = useUpdateBlockedSlot();
  const deleteBlockedSlotMut = useDeleteBlockedSlot();

  // Map raw appointments to the shape the view components expect.
  // Server-side filter via useAppointments(calendarId); defensive client filter kept
  // for the transitional render while selectedCalendar resolves.
  const appointments = useMemo(() => rawAppointments
    .filter(a => selectedCalendar ? a.calendar_id === selectedCalendar.id : true)
    .map(a => {
      const contact = contacts.find(c => c.id === a.contact_id);
      const min = a.minute ?? 0;
      const answers = appointmentAnswers({
        stored: a.form_answers,
        contact,
        formId: selectedCalendar?.linked_form_id,
        fields: forms.find(f => f.id === selectedCalendar?.linked_form_id)?.fields,
      });
      return {
        dataText: answers.length
          ? buildAppointmentText({ answers, date: a.date, hour: a.hour, minute: min, lang: selectedCalendar?.language })
          : "",
        id: a.id,
        name: contact?.name ?? "Sin contacto",
        email: contact?.email ?? "",
        phone: contact?.phone ?? "",
        date: a.date,
        time: `${String(a.hour).padStart(2, "0")}:${String(min).padStart(2, "0")}`,
        hour: a.hour,
        minute: min,
        service: a.service ?? "",
        status: a.status === "confirmed" ? "Confirmada" : "Cancelada",
        notes: a.notes ?? "",
        rawStatus: a.status,
        duration_min: a.duration_min ?? null,
        contact_id: a.contact_id ?? null,
        google_event_id: a.google_event_id ?? null,
        source: (a as any).source ?? null,
      };
    }), [rawAppointments, contacts, selectedCalendar, forms]);

  // Exclude Google events that were created from CRM appointments (already shown as appointments).
  const filteredGoogleEvents = useMemo(() => {
    const crmLinkedIds = new Set(
      rawAppointments.map(a => a.google_event_id).filter(Boolean)
    );
    return googleEvents.filter(ge => !crmLinkedIds.has(ge.google_event_id));
  }, [googleEvents, rawAppointments]);

  // Map raw blocked slots to the local BlockedSlot shape
  const blockedSlots: BlockedSlot[] = useMemo(() => rawBlocked.map(b => ({
    id: b.id,
    type: b.type,
    reason: b.reason ?? "",
    date: b.date ?? undefined,
    startHour:   b.start_hour   ?? undefined,
    startMinute: b.start_minute ?? undefined,
    endHour:     b.end_hour     ?? undefined,
    endMinute:   b.end_minute   ?? undefined,
    startDate: b.range_start ?? undefined,
    endDate:   b.range_end   ?? undefined,
  })), [rawBlocked]);

  const [view, setView] = useState<ViewMode>(() =>
    (localStorage.getItem("crm_calendar_view") as ViewMode | null) ?? "week"
  );
  const handleSetView = useCallback((v: ViewMode) => {
    setView(v);
    localStorage.setItem("crm_calendar_view", v);
  }, []);
  const [current, setCurrent] = useState(new Date());
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedGoogleEvent, setSelectedGoogleEvent] = useState<CrmGoogleEvent | null>(null);
  const [dropdownOpen, setDropdownOpen]   = useState(false);
  const [editingApptId, setEditingApptId] = useState<string | null>(null);
  const [editDate, setEditDate]           = useState("");
  const [editHour, setEditHour]           = useState(10);
  const [editMinute, setEditMinute]       = useState(0);
  const [editNotes, setEditNotes]         = useState("");
  const [deleteApptTarget, setDeleteApptTarget] = useState<{ id: string; name: string } | null>(null);
  const [selectedBlockId, setSelectedBlockId]   = useState<string | null>(null);
  const [deleteBlockTarget, setDeleteBlockTarget] = useState<{ id: string; name: string } | null>(null);

  // New appointment modal
  const [newAppt, setNewAppt] = useState<{ open: boolean; date: string; hour: number; minute: number; contactId: string; notes: string; service: string } | null>(null);

  const openNewAppt = (date: string, hour: number, minute: number = 0) =>
    setNewAppt({ open: true, date, hour, minute, contactId: "", notes: "", service: "" });

  const closeNewAppt = () => setNewAppt(null);

  const [blockModal, setBlockModal] = useState<{
    open: boolean;
    editingId?: string;
    type: "hours" | "fullday" | "range";
    date: string;
    startHour: number;
    startMinute: number;
    endHour: number;
    endMinute: number;
    startDate: string;
    endDate: string;
    reason: string;
  } | null>(null);

  const openBlockModal = () => setBlockModal({
    open: true, type: "hours",
    date: dateKey(current),
    startHour: hourMin, startMinute: 0,
    endHour: Math.min(hourMin + 1, hourMax - 1), endMinute: 0,
    startDate: dateKey(current), endDate: dateKey(current),
    reason: "",
  });

  const openEditBlockModal = (blk: BlockedSlot) => setBlockModal({
    open: true,
    editingId: blk.id,
    type: blk.type,
    date: blk.date ?? dateKey(current),
    startHour: blk.startHour ?? hourMin,
    startMinute: blk.startMinute ?? 0,
    endHour: blk.endHour ?? Math.min(hourMin + 1, hourMax - 1),
    endMinute: blk.endMinute ?? 0,
    startDate: blk.startDate ?? dateKey(current),
    endDate: blk.endDate ?? dateKey(current),
    reason: blk.reason ?? "",
  });

  const closeBlockModal = () => setBlockModal(null);

  const saveBlock = async () => {
    if (!blockModal || !selectedCalendar) return;

    if (blockModal.type === "hours") {
      const startTotal = blockModal.startHour * 60 + blockModal.startMinute;
      const endTotal   = blockModal.endHour   * 60 + blockModal.endMinute;
      if (endTotal <= startTotal) {
        toast.error("La hora de fin debe ser posterior a la hora de inicio");
        return;
      }
    }

    if (blockModal.type === "range") {
      if (!blockModal.startDate || !blockModal.endDate) {
        toast.error("Debes seleccionar fecha de inicio y fin");
        return;
      }
      if (blockModal.endDate < blockModal.startDate) {
        toast.error("La fecha de fin debe ser igual o posterior a la de inicio");
        return;
      }
    }

    const payload = {
      type: blockModal.type,
      reason: blockModal.reason || null,
      date: blockModal.type !== "range" ? blockModal.date : null,
      start_hour:   blockModal.type === "hours" ? blockModal.startHour   : null,
      start_minute: blockModal.type === "hours" ? blockModal.startMinute : 0,
      end_hour:     blockModal.type === "hours" ? blockModal.endHour     : null,
      end_minute:   blockModal.type === "hours" ? blockModal.endMinute   : 0,
      range_start: blockModal.type === "range" ? blockModal.startDate : null,
      range_end:   blockModal.type === "range" ? blockModal.endDate   : null,
    };

    try {
      if (blockModal.editingId) {
        await updateBlockedSlotMut.mutateAsync({ id: blockModal.editingId, ...payload });
        toast.success("Bloqueo actualizado");
      } else {
        await createBlockedSlot.mutateAsync({ calendar_id: selectedCalendar.id, ...payload });
        toast.success("Tiempo reservado");
      }
      closeBlockModal();
    } catch {
      toast.error("Error al guardar bloqueo");
    }
  };

  // null = new calendar form; string = edit by ID; undefined = not in config mode
  const [editingCalendarId, setEditingCalendarId] = useState<string | null | undefined>(undefined);
  // Derive always-fresh calendar object from live query data
  const canOpenConfig = editingCalendarId === null
    ? canCreateCalendar
    : !!editingCalendarId && canItem("calendarios", editingCalendarId, "edit");
  const editingCalendar = editingCalendarId === undefined || !canOpenConfig
    ? undefined
    : editingCalendarId === null
      ? null
      : (allCalendars.find(c => c.id === editingCalendarId) ?? null);

  const availability = selectedCalendar?.availability as WeeklySchedule | null | undefined;
  const calendarInterval = selectedCalendar?.duration_min ?? 30;
  const slotMinuteOptions = minutesForInterval(calendarInterval);
  const { min: hourMin, max: hourMax } = availabilityHourRange(availability);
  const slotHourOptions = Array.from({ length: hourMax - hourMin + 1 }, (_, i) => i + hourMin);
  const detail      = appointments.find((a) => a.id === selected);
  const blockDetail = blockedSlots.find((b) => b.id === selectedBlockId);

  const handleSelectAppt = (id: string) => {
    setSelected(id || null);
    if (id) setSelectedBlockId(null);
  };

  const handleSelectBlock = (blk: BlockedSlot) => {
    const newId = blk.id === selectedBlockId ? null : blk.id;
    setSelectedBlockId(newId);
    if (newId) setSelected(null);
  };

  const isLoading = loadingConfig || loadingForms || loadingAppts || loadingBlocked;

  const navigate = (dir: 1 | -1) => {
    const d = new Date(current);
    if (view === "day")   d.setDate(d.getDate() + dir);
    if (view === "week")  d.setDate(d.getDate() + dir * 7);
    if (view === "month") d.setMonth(d.getMonth() + dir);
    setCurrent(d);
  };

  const isTodayInView = () => {
    const td = new Date();
    if (view === "day") return sameDay(current, td);
    if (view === "week") {
      const mon = startOfWeek(current);
      const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
      return td.getTime() >= mon.getTime() && td.getTime() <= sun.getTime();
    }
    if (view === "month") {
      return current.getMonth() === td.getMonth() && current.getFullYear() === td.getFullYear();
    }
    return false;
  };
  const isToday = isTodayInView();

  const headerLabel = () => {
    if (view === "day") {
      return `${DAYS_ES[current.getDay()]} ${current.getDate()} de ${MONTHS_ES[current.getMonth()]} ${current.getFullYear()}`;
    }
    if (view === "week") {
      const mon = startOfWeek(current);
      const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
      if (mon.getMonth() === sun.getMonth())
        return `${mon.getDate()} – ${sun.getDate()} ${MONTHS_ES[mon.getMonth()]} ${mon.getFullYear()}`;
      return `${mon.getDate()} ${MONTHS_ES[mon.getMonth()]} – ${sun.getDate()} ${MONTHS_ES[sun.getMonth()]} ${mon.getFullYear()}`;
    }
    return `${MONTHS_ES[current.getMonth()]} ${current.getFullYear()}`;
  };

  // Loading state
  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 size={24} className="animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Config / create view
  if (editingCalendar !== undefined) {
    return (
      <CrmCalendarConfig
        existingCalendar={editingCalendar}
        onBack={() => setEditingCalendarId(undefined)}
        onCreated={(id) => handleSelectCalendar(id)}
        onGoogleConnected={() => {
          refetchCalendars();
          // Sync immediately and register push notification watch
          if (editingCalendarId) {
            supabase.functions.invoke("sync-google-calendar", {
              body: { calendar_config_id: editingCalendarId, register_watch: true },
            }).catch(() => {});
          }
        }}
      />
    );
  }

  // No calendar yet — force creation
  if (calendars.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24">
        <CalendarDays size={40} className="text-muted-foreground/20 mb-4" />
        <p className="text-sm font-medium mb-1">No hay ningún calendario configurado</p>
        {canCreateCalendar && (
          <>
            <p className="text-xs text-muted-foreground mb-5">
              Crea y vincula un calendario a un formulario para comenzar a recibir citas
            </p>
            <Button onClick={() => setEditingCalendarId(null)} className="h-9 rounded-xl text-sm font-medium px-5 gap-2">
              <Plus size={16} /> Crear Calendario
            </Button>
          </>
        )}
      </div>
    );
  }

  // Selected calendar exists but its linked form was deleted — block and offer recovery
  const linkedFormExists = selectedCalendar?.linked_form_id
    ? forms.some((f) => f.id === selectedCalendar.linked_form_id)
    : false;

  // Solo lo resuelve quien puede editar el calendario, y solo se sabe si puede leer los formularios
  // (sin ese permiso la base de datos no se los devuelve y parecería borrado).
  if (selectedCalendar && !linkedFormExists && canEditCalendar && can("formularios", "read")) {
    const BASIC_FORM_NAME = "Formulario Básico de Calendario";

    const handleLinkExisting = async (formId: string) => {
      try {
        await updateConfig.mutateAsync({ id: selectedCalendar.id, linked_form_id: formId });
        toast.success("Formulario vinculado correctamente");
      } catch {
        toast.error("Error al vincular formulario");
      }
    };

    const handleCreateBasic = async () => {
      try {
        const existing = forms.find((f) => f.name === BASIC_FORM_NAME);
        const form = existing ?? await createForm.mutateAsync({
          name: BASIC_FORM_NAME,
          fields: [
            { id: "field_name",  type: "text",  label: "Nombre",             required: true },
            { id: "field_email", type: "email", label: "Correo electrónico", required: true },
          ],
          submit_label: "Confirmar reserva",
          success_action: "popup",
          success_message: "¡Tu cita ha sido agendada!",
          success_image: "icon",
          redirect_url: null,
          slug: null,
        });
        await updateConfig.mutateAsync({ id: selectedCalendar.id, linked_form_id: form.id });
        toast.success("Formulario básico vinculado");
      } catch {
        toast.error("Error al crear el formulario");
      }
    };

    const isBusy = createForm.isPending || updateConfig.isPending;

    return (
      <div className="flex flex-col items-center justify-center py-24 max-w-md mx-auto text-center gap-5">
        <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center">
          <ClipboardList size={22} className="text-amber-600 dark:text-amber-400" />
        </div>
        <div>
          <p className="text-sm font-semibold mb-1">El formulario vinculado fue eliminado</p>
          <p className="text-xs text-muted-foreground">
            Este calendario no puede recibir citas sin un formulario. Vincula uno existente o crea un formulario básico.
          </p>
        </div>

        {forms.length > 0 && (
          <div className="w-full space-y-2">
            <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider text-left">
              Vincular formulario existente
            </p>
            <div className="border rounded-xl overflow-hidden divide-y">
              {forms.map((f) => (
                <button
                  key={f.id}
                  onClick={() => handleLinkExisting(f.id)}
                  disabled={isBusy}
                  className="w-full text-left px-4 py-3 text-sm hover:bg-secondary transition-colors flex items-center justify-between gap-3 disabled:opacity-50"
                >
                  <span>{f.name}</span>
                  <span className="text-[10px] text-muted-foreground shrink-0">Seleccionar →</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <Button
          onClick={handleCreateBasic}
          disabled={isBusy}
          variant="outline"
          className="w-full rounded-xl h-10 gap-2"
        >
          {isBusy ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
          Crear formulario básico
        </Button>
      </div>
    );
  }

  const handleConfirmDeleteAppt = async () => {
    if (!deleteApptTarget) return;
    try {
      await deleteAppointment.mutateAsync({ id: deleteApptTarget.id, name: deleteApptTarget.name });
      toast.success("Cita eliminada");
      setSelected(null);
    } catch {
      toast.error("Error al eliminar");
    } finally {
      setDeleteApptTarget(null);
    }
  };

  return (
    <>
    <DeleteConfirmDialog
      open={!!deleteApptTarget}
      onOpenChange={(open) => { if (!open) setDeleteApptTarget(null); }}
      onConfirm={handleConfirmDeleteAppt}
      isPending={deleteAppointment.isPending}
      description="Se eliminará la cita permanentemente."
    />
    <DeleteConfirmDialog
      open={!!deleteBlockTarget}
      onOpenChange={(open) => { if (!open) setDeleteBlockTarget(null); }}
      onConfirm={async () => {
        if (!deleteBlockTarget) return;
        try {
          await deleteBlockedSlotMut.mutateAsync({ id: deleteBlockTarget.id, name: deleteBlockTarget.name });
          toast.success("Bloqueo eliminado");
          setDeleteBlockTarget(null);
          setSelectedBlockId(null);
        } catch {
          toast.error("Error al eliminar bloqueo");
        }
      }}
      isPending={deleteBlockedSlotMut.isPending}
      description="Se eliminará el bloqueo permanentemente."
    />
    <div className="space-y-4">
      {/* ── Top Toolbar ── */}
      <div className="space-y-3">

        {/* Fila 1: Nombre del calendario + engranaje */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex-1 min-w-0">
            {/* Selector de calendario — iOS style */}
            <div className="relative">
              <button
                onClick={() => setDropdownOpen(!dropdownOpen)}
                className="flex items-center gap-2 bg-secondary/40 hover:bg-secondary/70 px-3 py-2 rounded-xl transition-all max-w-full"
              >
                <CalendarDays size={15} className="text-primary shrink-0" />
                <span className="text-base font-semibold text-foreground truncate">
                  {selectedCalendar?.name ?? "Seleccionar calendario"}
                </span>
                <ChevronDown size={14} className={`text-muted-foreground shrink-0 transition-transform ${dropdownOpen ? "rotate-180" : ""}`} />
              </button>

              {dropdownOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setDropdownOpen(false)} />
                  <div className="absolute top-full left-0 mt-2 w-72 bg-popover border border-border/80 rounded-2xl shadow-xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
                    <p className="px-4 pt-3 pb-1.5 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Tus calendarios</p>
                    <div className="rounded-2xl overflow-hidden mx-2 mb-1 border border-border/60">
                      {calendars.map((cal, idx) => {
                        const isActive = cal.id === (selectedCalendar?.id);
                        return (
                          <button
                            key={cal.id}
                            onClick={() => { handleSelectCalendar(cal.id); setDropdownOpen(false); }}
                            className={`w-full text-left px-4 py-3 text-sm flex items-center gap-3 transition-all ${
                              idx < calendars.length - 1 ? "border-b border-border/60" : ""
                            } ${isActive ? "bg-primary/8 text-primary font-semibold border-l-2 border-primary" : "hover:bg-secondary/80 text-foreground"}`}
                          >
                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${isActive ? "bg-primary/20" : "bg-secondary"}`}>
                              <CalendarDays size={13} className={isActive ? "text-primary" : "text-muted-foreground"} />
                            </div>
                            {cal.name ?? "Sin nombre"}
                          </button>
                        );
                      })}
                    </div>
                    {canCreateCalendar && (
                    <div className="px-2 pb-2">
                      <button
                        onClick={() => { setDropdownOpen(false); setEditingCalendarId(null); }}
                        className="w-full text-left px-4 py-3 text-sm flex items-center gap-3 text-primary font-medium hover:bg-primary/5 transition-colors rounded-xl"
                      >
                        <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                          <Plus size={13} className="text-primary" />
                        </div>
                        Crear nuevo calendario
                      </button>
                    </div>
                    )}
                  </div>
                </>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-1 pl-1">Gestión de citas</p>
          </div>

          {/* Engranaje — solo para quien puede editar este calendario */}
          {canEditCalendar && (
            <Button
              variant="ghost"
              size="icon"
              className="rounded-xl h-9 w-9 text-muted-foreground hover:text-foreground hover:bg-secondary shrink-0"
              onClick={() => setEditingCalendarId(selectedCalendar?.id ?? null)}
              title="Configurar calendario"
            >
              <Settings size={17} />
            </Button>
          )}
        </div>

        {/* Fila 2: Segmented control + botones de acción */}
        <div className="flex items-center gap-2">
          {/* Segmented control — sistema */}
          <div className="inline-flex items-center gap-0.5 bg-secondary/60 rounded-xl p-1 shrink-0">
            {(["day", "week", "month"] as ViewMode[]).map((v) => (
              <button
                key={v}
                onClick={() => handleSetView(v)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  view === v
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <span className="hidden sm:inline">{v === "day" ? "Día" : v === "week" ? "Semana" : "Mes"}</span>
                <span className="sm:hidden">{v === "day" ? "Día" : v === "week" ? "Sem" : "Mes"}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 ml-auto">
            {/* Reservar tiempo — solo desktop o ícono en mobile */}
            {canEditCalendar && (
              <Button
                variant="outline"
                onClick={openBlockModal}
                className="h-9 rounded-xl text-xs font-semibold px-3 gap-1.5 text-amber-700 dark:text-amber-400 hover:text-amber-800 hover:bg-amber-50 dark:hover:bg-amber-950/20 border-amber-300 dark:border-amber-700/40"
                title="Reservar tiempo personal"
              >
                <Coffee size={14} />
                <span className="hidden sm:inline">Reservar tiempo</span>
              </Button>
            )}
            {/* Nueva cita */}
            {canEditCalendar && (
              <Button
                onClick={() => openNewAppt(dateKey(current), 10, 0)}
                className="h-9 rounded-xl text-xs font-semibold px-3 gap-1.5"
              >
                <Plus size={14} />
                <span className="hidden sm:inline">Nueva cita</span>
                <span className="sm:hidden">Nueva</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* ── Date Navigation ── */}
      <div className="flex items-center gap-2 py-1 border-b border-border/40 pb-3">
        {/* Prev / Next */}
        <button
          onClick={() => navigate(-1)}
          className="w-8 h-8 flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors shrink-0"
        >
          <ChevronLeft size={17} />
        </button>

        {/* Fecha centrada */}
        <div className="flex-1 flex items-center justify-center gap-2 min-w-0">
          <h2 className="text-base font-bold text-foreground select-none capitalize truncate">
            {headerLabel()}
          </h2>
          {/* Chip "Hoy" junto a la fecha */}
          {!isToday && (
            <button
              onClick={() => setCurrent(new Date())}
              className="shrink-0 text-[11px] font-semibold text-primary bg-primary/10 hover:bg-primary/20 px-2.5 py-0.5 rounded-full transition-colors"
            >
              Hoy
            </button>
          )}
        </div>

        <button
          onClick={() => navigate(1)}
          className="w-8 h-8 flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors shrink-0"
        >
          <ChevronRight size={17} />
        </button>
      </div>

      <div className={`${view !== "month" ? "grid lg:grid-cols-[1fr_300px] gap-6 overflow-hidden" : ""}`}>
        {/* ── Calendar view ── */}
        <div className="min-w-0 overflow-hidden">

          {/* ── MOBILE: vistas ── */}
          {view === "day" && (
            <div className="lg:hidden">
              <MobileMonthStrip current={current} setCurrent={setCurrent} appointments={appointments} />
              <DayView
                current={current}
                onSelect={(id) => { setSelectedGoogleEvent(null); handleSelectAppt(id); }}
                selected={selected}
                onSlotClick={canEditCalendar ? openNewAppt : () => {}}
                onBlockClick={handleSelectBlock}
                blocked={blockedSlots}
                appointments={appointments}
                availability={availability}
                interval={calendarInterval}
                googleEvents={filteredGoogleEvents}
                onGoogleEventClick={(evt) => { setSelected(null); setSelectedBlockId(null); setSelectedGoogleEvent(evt); }}
              />
            </div>
          )}
          {view === "week" && (
            <div className="lg:hidden">
              <WeekView
                current={current}
                onSelect={(id) => { setSelectedGoogleEvent(null); handleSelectAppt(id); }}
                selected={selected}
                onSlotClick={canEditCalendar ? openNewAppt : () => {}}
                onBlockClick={handleSelectBlock}
                blocked={blockedSlots}
                appointments={appointments}
                availability={availability}
                interval={calendarInterval}
                googleEvents={filteredGoogleEvents}
                onGoogleEventClick={(evt) => { setSelected(null); setSelectedBlockId(null); setSelectedGoogleEvent(evt); }}
              />
            </div>
          )}

          {/* Mobile: MonthView */}
          {view === "month" && (
            <div className="lg:hidden">
              <MonthView current={current} onSelect={handleSelectAppt} selected={selected} onBlockClick={handleSelectBlock} selectedBlockId={selectedBlockId} blocked={blockedSlots} appointments={appointments} />
            </div>
          )}

          {/* ── DESKTOP: vista elegida ── */}
          <div className="hidden lg:block">
            {view === "day"   && <DayView   current={current} onSelect={(id) => { setSelectedGoogleEvent(null); handleSelectAppt(id); }} selected={selected} onSlotClick={canEditCalendar ? openNewAppt : () => {}} onBlockClick={handleSelectBlock} blocked={blockedSlots} appointments={appointments} availability={availability} interval={calendarInterval} googleEvents={filteredGoogleEvents} onGoogleEventClick={(evt) => { setSelected(null); setSelectedBlockId(null); setSelectedGoogleEvent(evt); }} />}
            {view === "week"  && <WeekView  current={current} onSelect={(id) => { setSelectedGoogleEvent(null); handleSelectAppt(id); }} selected={selected} onSlotClick={canEditCalendar ? openNewAppt : () => {}} onBlockClick={handleSelectBlock} blocked={blockedSlots} appointments={appointments} availability={availability} interval={calendarInterval} googleEvents={filteredGoogleEvents} onGoogleEventClick={(evt) => { setSelected(null); setSelectedBlockId(null); setSelectedGoogleEvent(evt); }} />}
            {view === "month" && <MonthView current={current} onSelect={handleSelectAppt} selected={selected} onBlockClick={handleSelectBlock} selectedBlockId={selectedBlockId} blocked={blockedSlots} appointments={appointments} />}
          </div>
        </div>

        {/* ── Detail panel — día & semana, solo desktop ── */}
        {view !== "month" && (
          <div className="hidden lg:block bg-card border rounded-2xl p-5 h-fit">
            {selectedGoogleEvent ? (
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                    <img src="https://www.gstatic.com/images/branding/product/1x/calendar_2020q4_16dp.png" alt="Google Calendar" className="w-6 h-6" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm truncate">{selectedGoogleEvent.title ?? "Evento de Google Calendar"}</p>
                    <p className="text-[10px] text-muted-foreground mt-0.5">Google Calendar</p>
                  </div>
                  <button onClick={() => setSelectedGoogleEvent(null)} className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors shrink-0">
                    <X size={14} />
                  </button>
                </div>
                <div className="space-y-3 text-sm">
                  <p className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-medium">Detalles del evento</p>
                  {(() => {
                    const s = new Date(selectedGoogleEvent.start_at);
                    const e = new Date(selectedGoogleEvent.end_at);
                    const pad = (n: number) => String(n).padStart(2, "0");
                    const dateStr = `${s.getFullYear()}-${pad(s.getMonth()+1)}-${pad(s.getDate())}`;
                    const startStr = `${pad(s.getHours())}:${pad(s.getMinutes())}`;
                    const endStr   = `${pad(e.getHours())}:${pad(e.getMinutes())}`;
                    const durMin = Math.round((e.getTime() - s.getTime()) / 60000);
                    const durStr = durMin >= 60 ? `${Math.floor(durMin/60)}h ${durMin%60>0?durMin%60+"min":""}`.trim() : `${durMin} min`;
                    return (
                      <div className="space-y-2.5">
                        {([["Fecha", dateStr], ["Hora", `${startStr} – ${endStr}`], ["Duración", durStr]] as [string,string][]).map(([label, value]) => (
                          <div key={label}>
                            <p className="text-[10px] text-muted-foreground/70">{label}</p>
                            <p className="font-medium text-xs">{value}</p>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                  <div className="pt-1">
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2.5 py-1 rounded-full">
                      <img src="https://www.gstatic.com/images/branding/product/1x/calendar_2020q4_16dp.png" alt="" className="w-3 h-3" />
                      Importado de Google Calendar
                    </span>
                  </div>
                </div>
              </div>
            ) : blockDetail ? (
              <BlockDetailPanel
                block={blockDetail}
                canEdit={canEditCalendar}
                onEdit={() => openEditBlockModal(blockDetail)}
                onDelete={() => setDeleteBlockTarget({ id: blockDetail.id, name: blockDetail.reason || "Bloqueo" })}
              />
            ) : detail ? (
              <div className="space-y-5">
                {/* Avatar + nombre + estado */}
                <div className="flex items-start gap-3">
                  <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-sm font-bold shrink-0 ${getAvatarColor(detail.name)}`}>
                    {detail.name.substring(0, 2).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm truncate">{detail.name}</p>
                    <span className={`mt-1 inline-block text-[10px] font-semibold px-2.5 py-1 rounded-full border ${statusStyles[detail.status] || ""}`}>
                      {detail.status}
                    </span>
                  </div>
                  {canEditCalendar && (
                    <div className="flex items-center gap-0.5 mt-0.5 shrink-0">
                      <button
                        onClick={() => { setEditingApptId(detail.id); setEditDate(detail.date); setEditHour(detail.hour); setEditMinute(detail.minute ?? 0); setEditNotes(detail.notes ?? ""); }}
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                        title="Editar cita"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={() => setDeleteApptTarget({ id: detail.id, name: `Cita con ${detail.name} el ${detail.date}` })}
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                        title="Eliminar cita"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-4 text-sm">
                  {/* Info de la cita */}
                  <div>
                    <p className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-medium mb-2">Información de la Cita</p>
                    <div className="space-y-2.5">
                      {([
                        ["Fecha",    detail.date],
                        ["Hora",     detail.time],
                        ["Duración", `${detail.duration_min} min`],
                      ] as (readonly [string, string] | null)[]).filter((v): v is readonly [string, string] => !!v && !!v[1]).map(([label, value]) => (
                        <div key={label}>
                          <p className="text-[10px] text-muted-foreground/70">{label}</p>
                          <p className="font-medium text-xs">{value}</p>
                        </div>
                      ))}
                      {(detail as any).source === "ai_agent" && (
                        <div>
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                            Agendado por IA
                          </span>
                        </div>
                      )}
                      {detail.google_event_id && (
                        <div className="pt-1">
                          <p className="text-[10px] text-green-600 flex items-center gap-1">
                            <span>✓ Sincronizada con Google</span>
                          </p>
                        </div>
                      )}
                      {(detail.notes || detail.service) && (
                        <div className="pt-1 border-t">
                          <p className="text-[10px] text-muted-foreground/70">Notas</p>
                          <p className="text-xs mt-1">{detail.notes || detail.service}</p>
                        </div>
                      )}
                    </div>
                  </div>

                  <AppointmentDataText key={detail.id} text={detail.dataText} />

                  {/* Info del contacto */}
                  {detail.contact_id && (() => {
                    const contact = contacts.find(c => c.id === detail.contact_id);
                    if (!contact) return null;
                    return (
                      <div className="border-t pt-4">
                        <p className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-medium mb-2">Información del Contacto</p>
                        <div className="space-y-2.5">
                          {([
                            ["Email",    contact.email],
                            ["Teléfono", contact.phone],
                            ["Empresa",  contact.company],
                          ] as readonly (readonly [string, string | undefined])[]).filter((pair): pair is readonly [string, string] => !!pair[1]).map(([label, value]) => (
                            <div key={label}>
                              <p className="text-[10px] text-muted-foreground/70">{label}</p>
                              <p className="font-medium text-xs">{value}</p>
                            </div>
                          ))}
                          {contact.tags && Array.isArray(contact.tags) && contact.tags.length > 0 && (
                            <div>
                              <p className="text-[10px] text-muted-foreground/70 mb-1">Tags</p>
                              <div className="flex flex-wrap gap-1">
                                {contact.tags.map(tag => (
                                  <span key={tag} className="text-[10px] px-2 py-0.5 rounded-full bg-secondary/50 text-secondary-foreground">
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                          {contact.notes && (
                            <div className="pt-1 border-t">
                              <p className="text-[10px] text-muted-foreground/70">Notas del Contacto</p>
                              <p className="text-xs mt-1">{contact.notes}</p>
                            </div>
                          )}
                          <OnboardingDocButton key={contact.id} contact={contact} contacts={contacts} />
                          {onNavigateToContact && (
                            <button
                              onClick={() => onNavigateToContact(detail.contact_id!)}
                              className="mt-2 w-full h-8 flex items-center justify-center gap-1.5 rounded-xl bg-primary/10 hover:bg-primary/20 transition-colors text-xs font-semibold text-primary"
                            >
                              <User size={12} /> Ver ficha completa del contacto
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            ) : (
              /* ── Empty state mejorado ── */
              <div className="py-8 text-center space-y-3">
                <CalendarDays size={20} className="text-muted-foreground/20 mx-auto" />
                <div>
                  <p className="text-xs font-medium text-foreground">Selecciona una cita</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">para ver los detalles</p>
                </div>
                {/* Próximas citas del día/semana — accesos rápidos */}
                {(() => {
                  const now = new Date();
                  const nowKey = dateKey(now);
                  const nowMin = now.getHours() * 60 + now.getMinutes();
                  const upcoming = appointments
                    .filter(a => {
                      if (a.rawStatus === "cancelled") return false;
                      if (a.date < nowKey) return false;
                      if (a.date === nowKey && a.hour * 60 + (a.minute ?? 0) < nowMin) return false;
                      return true;
                    })
                    .sort((a, b) => a.date.localeCompare(b.date) || a.hour - b.hour)
                    .slice(0, 4);
                  if (!upcoming.length) return null;
                  return (
                    <div className="text-left mt-4 space-y-1.5">
                      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider px-1">Próximas citas</p>
                      {upcoming.map(a => (
                        <button
                          key={a.id}
                          onClick={() => handleSelectAppt(a.id)}
                          className="w-full text-left px-3 py-2 rounded-xl bg-secondary/40 hover:bg-secondary/70 transition-colors flex items-center gap-2"
                        >
                          <div className={`w-6 h-6 rounded-lg flex items-center justify-center text-[10px] font-bold shrink-0 ${getAvatarColor(a.name)}`}>
                            {a.name.substring(0, 1).toUpperCase()}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-medium truncate">{a.name}</p>
                            <p className="text-[10px] text-muted-foreground">{a.date} · {a.time}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        )}

        {/* ── Mobile bottom sheet — day & week detail ── */}
        {view !== "month" && (detail || blockDetail || selectedGoogleEvent) && (
          <div className="lg:hidden">
            {/* Backdrop */}
            <div
              className="fixed inset-0 bg-black/50 z-40 backdrop-blur-[1px]"
              onClick={() => { setSelected(null); setSelectedBlockId(null); setSelectedGoogleEvent(null); }}
            />
            {/* Sheet */}
            <div className="fixed bottom-0 inset-x-0 z-50 bg-card rounded-t-3xl shadow-2xl max-h-[85dvh] flex flex-col">
              {/* Handle prominente */}
              <div className="flex justify-center pt-4 pb-2 shrink-0">
                <div className="w-12 h-1.5 rounded-full bg-muted-foreground/25" />
              </div>
              {/* Close button */}
              <button
                onClick={() => { setSelected(null); setSelectedBlockId(null); setSelectedGoogleEvent(null); }}
                className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full bg-secondary/70 hover:bg-secondary transition-colors text-muted-foreground"
              >
                <X size={15} />
              </button>

              {/* Scrollable content */}
              <div className="overflow-y-auto px-5 pt-2 pb-8">
                {selectedGoogleEvent ? (
                  <div className="space-y-5 pb-2">
                    {/* Header */}
                    <div className="flex items-start gap-3">
                      <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                        <img src="https://www.gstatic.com/images/branding/product/1x/calendar_2020q4_16dp.png" alt="Google" className="w-7 h-7" />
                      </div>
                      <div className="flex-1 min-w-0 pt-1">
                        <p className="font-semibold text-base truncate leading-tight">{selectedGoogleEvent.title ?? "Evento de Google Calendar"}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">Google Calendar</p>
                      </div>
                    </div>
                    <div className="border-t border-border/50" />
                    {/* Details */}
                    <div className="space-y-3">
                      <p className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-semibold">Detalles del evento</p>
                      {(() => {
                        const s = new Date(selectedGoogleEvent.start_at);
                        const e = new Date(selectedGoogleEvent.end_at);
                        const pad = (n: number) => String(n).padStart(2, "0");
                        const dateStr  = `${s.getFullYear()}-${pad(s.getMonth()+1)}-${pad(s.getDate())}`;
                        const startStr = `${pad(s.getHours())}:${pad(s.getMinutes())}`;
                        const endStr   = `${pad(e.getHours())}:${pad(e.getMinutes())}`;
                        const durMin = Math.round((e.getTime() - s.getTime()) / 60000);
                        const durStr = durMin >= 60 ? `${Math.floor(durMin/60)}h ${durMin%60>0?" "+durMin%60+"min":""}`.trim() : `${durMin} min`;
                        return (
                          <div className="bg-secondary/30 rounded-2xl overflow-hidden divide-y divide-border/50">
                            {([["Fecha", dateStr], ["Hora", `${startStr} – ${endStr}`], ["Duración", durStr]] as [string,string][]).map(([label, value]) => (
                              <div key={label} className="flex items-center justify-between px-4 py-3">
                                <p className="text-xs text-muted-foreground">{label}</p>
                                <p className="text-xs font-semibold text-foreground">{value}</p>
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-3 py-1 rounded-full">
                        <img src="https://www.gstatic.com/images/branding/product/1x/calendar_2020q4_16dp.png" alt="" className="w-3 h-3" />
                        Importado de Google Calendar
                      </span>
                    </div>
                  </div>
                ) : blockDetail ? (
                  <div className="space-y-5 pb-2">
                    {/* Header */}
                    <div className="flex items-start gap-3">
                      <div className="w-12 h-12 rounded-xl bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center shrink-0">
                        <Coffee size={22} className="text-amber-600 dark:text-amber-400" />
                      </div>
                      <div className="flex-1 min-w-0 pt-1">
                        <p className="font-semibold text-base truncate leading-tight">{blockDetail.reason || "Hora bloqueada"}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {blockDetail.type === "fullday" ? "Día completo bloqueado" : blockDetail.type === "range" ? "Rango de días" : "Horas bloqueadas"}
                        </p>
                      </div>
                    </div>
                    <div className="border-t border-border/50" />
                    {/* Details */}
                    <div className="space-y-3">
                      <p className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-semibold">Detalles del bloqueo</p>
                      <div className="bg-secondary/30 rounded-2xl overflow-hidden divide-y divide-border/50">
                        {blockDetail.type === "hours" && blockDetail.date && (
                          <div className="flex items-center justify-between px-4 py-3">
                            <p className="text-xs text-muted-foreground">Fecha</p>
                            <p className="text-xs font-semibold text-foreground">{blockDetail.date}</p>
                          </div>
                        )}
                        {blockDetail.type === "range" && blockDetail.startDate && (
                          <div className="flex items-center justify-between px-4 py-3">
                            <p className="text-xs text-muted-foreground">Desde</p>
                            <p className="text-xs font-semibold text-foreground">{blockDetail.startDate}</p>
                          </div>
                        )}
                        {blockDetail.type === "range" && blockDetail.endDate && (
                          <div className="flex items-center justify-between px-4 py-3">
                            <p className="text-xs text-muted-foreground">Hasta</p>
                            <p className="text-xs font-semibold text-foreground">{blockDetail.endDate}</p>
                          </div>
                        )}
                        {blockDetail.type === "hours" && blockDetail.startHour != null && (
                          <div className="flex items-center justify-between px-4 py-3">
                            <p className="text-xs text-muted-foreground">Horario</p>
                            <p className="text-xs font-semibold text-foreground">{formatBlockRange(blockDetail)}</p>
                          </div>
                        )}
                        {blockDetail.reason && (
                          <div className="flex items-center justify-between px-4 py-3">
                            <p className="text-xs text-muted-foreground">Motivo</p>
                            <p className="text-xs font-semibold text-foreground truncate max-w-[55%] text-right">{blockDetail.reason}</p>
                          </div>
                        )}
                      </div>
                    </div>
                    {/* Actions */}
                    {canEditCalendar && (
                      <div className="flex gap-3 pt-1">
                        <button
                          onClick={() => { openEditBlockModal(blockDetail); setSelectedBlockId(null); }}
                          className="flex-1 h-12 flex items-center justify-center gap-2 rounded-2xl bg-secondary/60 hover:bg-secondary transition-colors text-sm font-semibold text-foreground"
                        >
                          <Pencil size={15} /> Editar
                        </button>
                        <button
                          onClick={() => { setDeleteBlockTarget({ id: blockDetail.id, name: blockDetail.reason || "Bloqueo" }); setSelectedBlockId(null); }}
                          className="flex-1 h-12 flex items-center justify-center gap-2 rounded-2xl bg-destructive/10 hover:bg-destructive/20 transition-colors text-sm font-semibold text-destructive"
                        >
                          <Trash2 size={15} /> Eliminar
                        </button>
                      </div>
                    )}
                  </div>
                ) : detail ? (
                  <div className="space-y-5 pb-2">
                    {/* Cabecera: avatar coloreado + nombre + badge estado */}
                    <div className="flex items-start gap-3">
                      <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-sm font-bold shrink-0 ${getAvatarColor(detail.name)}`}>
                        {detail.name.substring(0, 2).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0 pt-0.5">
                        <p className="font-semibold text-base truncate leading-tight">{detail.name}</p>
                        <span className={`mt-1.5 inline-block text-xs font-semibold px-3 py-1 rounded-full border ${statusStyles[detail.status] || ""}`}>
                          {detail.status}
                        </span>
                      </div>
                    </div>

                    {/* Separador */}
                    <div className="border-t border-border/50" />

                    {/* Info de la cita */}
                    <div className="space-y-3">
                      <p className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-semibold">Información de la Cita</p>
                      <div className="bg-secondary/30 rounded-2xl overflow-hidden divide-y divide-border/50">
                        {([
                          ["Fecha",    detail.date],
                          ["Hora",     detail.time],
                          ["Duración", detail.duration_min ? `${detail.duration_min} min` : null],
                          detail.service ? ["Servicio", detail.service] : null,
                        ] as (readonly [string, string | null] | null)[]).filter((v): v is readonly [string, string] => !!v && !!v[1]).map(([label, value]) => (
                          <div key={label} className="flex items-center justify-between px-4 py-3">
                            <p className="text-xs text-muted-foreground">{label}</p>
                            <p className="text-xs font-semibold text-foreground">{value}</p>
                          </div>
                        ))}
                      </div>
                      {(detail as any).source === "ai_agent" && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-primary/10 text-primary px-3 py-1 rounded-full">
                          Agendado por IA
                        </span>
                      )}
                      {detail.google_event_id && (
                        <p className="text-[11px] text-green-600 font-medium">✓ Sincronizada con Google</p>
                      )}
                      {detail.notes && (
                        <div className="bg-secondary/30 rounded-2xl px-4 py-3">
                          <p className="text-[10px] text-muted-foreground/70 mb-1">Notas</p>
                          <p className="text-sm">{detail.notes}</p>
                        </div>
                      )}
                    </div>

                    <AppointmentDataText key={detail.id} text={detail.dataText} />

                    {/* Info del contacto */}
                    {detail.contact_id && (() => {
                      const contact = contacts.find(c => c.id === detail.contact_id);
                      if (!contact) return null;
                      const contactRows = ([
                        ["Email",    contact.email],
                        ["Teléfono", contact.phone],
                        ["Empresa",  contact.company],
                      ] as readonly (readonly [string, string | undefined])[]).filter((pair): pair is readonly [string, string] => !!pair[1]);
                      if (!contactRows.length) return null;
                      return (
                        <div className="space-y-3">
                          <p className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-semibold">Contacto</p>
                          <div className="bg-secondary/30 rounded-2xl overflow-hidden divide-y divide-border/50">
                            {contactRows.map(([label, value]) => (
                              <div key={label} className="flex items-center justify-between px-4 py-3">
                                <p className="text-xs text-muted-foreground">{label}</p>
                                <p className="text-xs font-semibold text-foreground truncate max-w-[55%] text-right">{value}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                    {(() => {
                      const contact = contacts.find(c => c.id === detail.contact_id);
                      return contact ? <OnboardingDocButton key={contact.id} contact={contact} contacts={contacts} /> : null;
                    })()}

                    {/* Botón ir a contacto */}
                    {detail.contact_id && onNavigateToContact && (
                      <button
                        onClick={() => { onNavigateToContact(detail.contact_id!); setSelected(null); setSelectedBlockId(null); setSelectedGoogleEvent(null); }}
                        className="w-full h-12 flex items-center justify-center gap-2 rounded-2xl bg-primary/10 hover:bg-primary/20 transition-colors text-sm font-semibold text-primary"
                      >
                        <User size={15} /> Ver ficha del contacto
                      </button>
                    )}

                    {/* Botones de acción accesibles */}
                    {canEditCalendar && (
                      <div className="flex gap-3 pt-1">
                        <button
                          onClick={() => { setEditingApptId(detail.id); setEditDate(detail.date); setEditHour(detail.hour); setEditMinute(detail.minute ?? 0); setEditNotes(detail.notes ?? ""); setSelected(null); }}
                          className="flex-1 h-12 flex items-center justify-center gap-2 rounded-2xl bg-secondary/60 hover:bg-secondary transition-colors text-sm font-semibold text-foreground"
                        >
                          <Pencil size={15} /> Editar
                        </button>
                        <button
                          onClick={() => { setDeleteApptTarget({ id: detail.id, name: `Cita con ${detail.name} el ${detail.date}` }); setSelected(null); }}
                          className="flex-1 h-12 flex items-center justify-center gap-2 rounded-2xl bg-destructive/10 hover:bg-destructive/20 transition-colors text-sm font-semibold text-destructive"
                        >
                          <Trash2 size={15} /> Eliminar
                        </button>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        )}

        {/* Block detail — month view (below) */}
        {view === "month" && blockDetail && !detail && (
          <div className="bg-card border rounded-2xl p-5 mt-4">
            <BlockDetailPanel
              block={blockDetail}
              canEdit={canEditCalendar}
              onEdit={() => openEditBlockModal(blockDetail)}
              onDelete={() => setDeleteBlockTarget({ id: blockDetail.id, name: blockDetail.reason || "Bloqueo" })}
            />
          </div>
        )}

        {/* ── Detail panel — month view (debajo) ── */}
        {view === "month" && detail && (
          <div className="bg-card border rounded-2xl p-5 mt-4 space-y-4">
            <div className="flex justify-between items-start">
              <div className="flex items-center gap-3 overflow-hidden">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold shrink-0 ${getAvatarColor(detail.name)}`}>
                  {detail.name.substring(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate">{detail.name}</p>
                  <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5 truncate">
                    <Clock size={11} className="shrink-0" /> {detail.date} · {detail.time}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 ml-4">
                <span className={`text-[10px] font-semibold px-2.5 py-1 rounded-full border ${statusStyles[detail.status] || ""}`}>
                  {detail.status}
                </span>
                {canEditCalendar && (
                  <div className="flex items-center gap-0.5 border-l pl-2 border-border/40">
                    <button
                      onClick={() => { setEditingApptId(detail.id); setEditDate(detail.date); setEditHour(detail.hour); setEditMinute(detail.minute ?? 0); setEditNotes(detail.notes ?? ""); }}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                      title="Editar cita"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      onClick={() => setDeleteApptTarget({ id: detail.id, name: `Cita con ${detail.name} el ${detail.date}` })}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                      title="Eliminar cita"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Detalles expandidos */}
            <div className="space-y-4 text-sm pt-3 border-t">
              <div>
                <p className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-medium mb-2">Información de la Cita</p>
                <div className="space-y-2.5">
                  {([
                    ["Duración", detail.duration_min ? `${detail.duration_min} min` : null],
                    detail.service ? ["Servicio", detail.service] : null,
                  ] as (readonly [string, string | null] | null)[]).filter((v): v is readonly [string, string] => !!v && !!v[1]).map(([label, value]) => (
                    <div key={label}>
                      <p className="text-[10px] text-muted-foreground/70">{label}</p>
                      <p className="font-medium text-xs">{value}</p>
                    </div>
                  ))}
                  {detail.google_event_id && (
                    <div className="pt-1">
                      <p className="text-[10px] text-green-600 flex items-center gap-1">
                        <span>✓ Sincronizada con Google</span>
                      </p>
                    </div>
                  )}
                  {detail.notes && (
                    <div className="pt-1 border-t">
                      <p className="text-[10px] text-muted-foreground/70">Notas</p>
                      <p className="text-xs mt-1">{detail.notes}</p>
                    </div>
                  )}
                </div>
              </div>

              <AppointmentDataText key={detail.id} text={detail.dataText} />

              {detail.contact_id && (() => {
                const contact = contacts.find(c => c.id === detail.contact_id);
                if (!contact) return null;
                return (
                  <div className="border-t pt-4">
                    <p className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-medium mb-2">Información del Contacto</p>
                    <div className="space-y-2.5">
                      {([
                        ["Email",    contact.email],
                        ["Teléfono", contact.phone],
                        ["Empresa",  contact.company],
                      ] as readonly (readonly [string, string | undefined])[]).filter((pair): pair is readonly [string, string] => !!pair[1]).map(([label, value]) => (
                        <div key={label}>
                          <p className="text-[10px] text-muted-foreground/70">{label}</p>
                          <p className="font-medium text-xs">{value}</p>
                        </div>
                      ))}
                      {contact.tags && Array.isArray(contact.tags) && contact.tags.length > 0 && (
                        <div>
                          <p className="text-[10px] text-muted-foreground/70 mb-1">Tags</p>
                          <div className="flex flex-wrap gap-1">
                            {contact.tags.map((tag: string) => (
                              <span key={tag} className="text-[10px] px-2 py-0.5 rounded-full bg-secondary/50 text-secondary-foreground">
                                {tag}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                      {contact.notes && (
                        <div className="pt-1 border-t">
                          <p className="text-[10px] text-muted-foreground/70">Notas del Contacto</p>
                          <p className="text-xs mt-1">{contact.notes}</p>
                        </div>
                      )}
                      <OnboardingDocButton key={contact.id} contact={contact} contacts={contacts} />
                      {onNavigateToContact && (
                        <button
                          onClick={() => onNavigateToContact(detail.contact_id!)}
                          className="mt-2 w-full h-8 flex items-center justify-center gap-1.5 rounded-xl bg-primary/10 hover:bg-primary/20 transition-colors text-xs font-semibold text-primary"
                        >
                          <User size={12} /> Ver ficha completa del contacto
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        )}
      </div>

      {/* ─── New Appointment / Block Time Modal ─── */}
      <Dialog open={!!newAppt?.open} onOpenChange={(open) => !open && closeNewAppt()}>
        <DialogContent className="sm:max-w-[440px]">
          <SlotDialog
            newAppt={newAppt}
            contacts={contacts}
            onClose={closeNewAppt}
            onChangeAppt={(patch) => setNewAppt((p) => p && ({ ...p, ...patch }))}
            onSaveAppt={async () => {
              if (!newAppt) return;
              if (!selectedCalendar) { toast.error("Selecciona un calendario primero"); return; }

              const apptDate   = newAppt.date;
              const apptHour   = newAppt.hour;
              const apptMinute = newAppt.minute ?? 0;
              const duration   = calendarInterval;
              const buffer     = (selectedCalendar as any).buffer_min ?? 0;
              const [_y, _m, _d] = apptDate.split("-").map(Number);
              const dow        = new Date(Date.UTC(_y, _m - 1, _d)).getUTCDay();
              const reqStart   = apptHour * 60 + apptMinute;
              const reqEnd     = reqStart + duration;

              if (!isSlotAvailable(availability, dow, apptHour, apptMinute, duration)) {
                toast.error("El horario está fuera de la disponibilidad del calendario");
                return;
              }
              if (isSlotBlockedAt(blockedSlots, apptDate, apptHour, apptMinute)) {
                toast.error("El horario está bloqueado");
                return;
              }
              const hasConflict = appointments
                .filter(a => a.date === apptDate && a.rawStatus !== "cancelled")
                .some(a => {
                  const aStart = a.hour * 60 + (a.minute ?? 0);
                  const aEnd   = aStart + (a.duration_min ?? duration);
                  return reqEnd + buffer > aStart && aEnd + buffer > reqStart;
                });
              if (hasConflict) {
                toast.error("Ya existe una cita en ese horario");
                return;
              }

              try {
                await createAppointment.mutateAsync({
                  calendar_id: selectedCalendar.id,
                  contact_id: newAppt.contactId || null,
                  date: newAppt.date,
                  hour: newAppt.hour,
                  minute: newAppt.minute,
                  duration_min: calendarInterval,
                  service: newAppt.service || null,
                  notes: newAppt.notes || null,
                  status: "confirmed",
                });
                toast.success("Cita agendada");
                closeNewAppt();
              } catch {
                toast.error("Error al agendar cita");
              }
            }}
            onSaveBlock={async ({ type, date, startHour, startMinute, endHour, endMinute, reason }) => {
              if (!selectedCalendar) { toast.error("Selecciona un calendario primero"); return; }
              if (type === "hours") {
                const startTotal = startHour * 60 + startMinute;
                const endTotal   = endHour   * 60 + endMinute;
                if (endTotal <= startTotal) {
                  toast.error("La hora de fin debe ser posterior a la hora de inicio");
                  return;
                }
              }
              try {
                await createBlockedSlot.mutateAsync({
                  calendar_id: selectedCalendar.id,
                  type,
                  reason: reason || null,
                  date: type !== "range" ? date : null,
                  start_hour:   type === "hours" ? startHour   : null,
                  start_minute: type === "hours" ? startMinute : 0,
                  end_hour:     type === "hours" ? endHour     : null,
                  end_minute:   type === "hours" ? endMinute   : 0,
                  range_start: type === "range" ? date : null,
                  range_end:   type === "range" ? date : null,
                });
                toast.success("Tiempo reservado");
                closeNewAppt();
              } catch {
                toast.error("Error al reservar tiempo");
              }
            }}
            isSavingAppt={createAppointment.isPending}
            isSavingBlock={createBlockedSlot.isPending}
            apptMinuteOptions={slotMinuteOptions}
            apptHourOptions={slotHourOptions}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={!!editingApptId} onOpenChange={(open) => { if (!open) setEditingApptId(null); }}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Editar Cita</DialogTitle>
            <DialogDescription>
              Modifica la fecha u hora agendada para {appointments.find(a => a.id === editingApptId)?.name}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-1.5">
              <label htmlFor="edit-date" className="text-sm font-medium">Fecha</label>
              <Input
                id="edit-date"
                type="date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="h-9 text-base md:text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="edit-hour" className="text-sm font-medium">Hora</label>
                <div className="relative">
                  <select
                    value={editHour}
                    onChange={(e) => setEditHour(Number(e.target.value))}
                    className="w-full h-9 rounded-lg border bg-background text-base md:text-sm pl-3 pr-8 appearance-none focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    {slotHourOptions.map((h) => (
                      <option key={h} value={h}>{String(h).padStart(2, "0")}</option>
                    ))}
                  </select>
                  <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                </div>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="edit-minute" className="text-sm font-medium">Min.</label>
                <div className="relative">
                  <select
                    value={editMinute}
                    onChange={(e) => setEditMinute(Number(e.target.value))}
                    className="w-full h-9 rounded-lg border bg-background text-base md:text-sm pl-3 pr-8 appearance-none focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    {[...new Set([...slotMinuteOptions, editMinute])].sort((a, b) => a - b).map((m) => (
                      <option key={m} value={m}>{String(m).padStart(2, "0")}</option>
                    ))}
                  </select>
                  <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                </div>
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Notas</label>
              <textarea
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                rows={3}
                placeholder="Motivo de la cita, indicaciones..."
                className="w-full rounded-lg border bg-background text-base md:text-sm px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingApptId(null)} className="h-9">Cancelar</Button>
            <Button 
              disabled={updateAppointment.isPending}
              onClick={async () => {
                if (!editingApptId) return;

                const duration = calendarInterval;
                const buffer   = (selectedCalendar as any)?.buffer_min ?? 0;
                const [ey, em, ed] = editDate.split("-").map(Number);
                const dow      = new Date(Date.UTC(ey, em - 1, ed)).getUTCDay();
                const reqStart = editHour * 60 + editMinute;
                const reqEnd   = reqStart + duration;

                if (!isSlotAvailable(availability, dow, editHour, editMinute, duration)) {
                  toast.error("El horario está fuera de la disponibilidad del calendario");
                  return;
                }
                if (isSlotBlockedAt(blockedSlots, editDate, editHour, editMinute)) {
                  toast.error("El horario está bloqueado");
                  return;
                }
                const hasConflict = appointments
                  .filter(a => a.date === editDate && a.rawStatus !== "cancelled" && a.id !== editingApptId)
                  .some(a => {
                    const aStart = a.hour * 60 + (a.minute ?? 0);
                    const aEnd   = aStart + (a.duration_min ?? duration);
                    return reqEnd + buffer > aStart && aEnd + buffer > reqStart;
                  });
                if (hasConflict) {
                  toast.error("Ya existe una cita en ese horario");
                  return;
                }

                try {
                  await updateAppointment.mutateAsync({
                    id: editingApptId,
                    date: editDate,
                    hour: editHour,
                    minute: editMinute,
                    notes: editNotes || null,
                  });
                  toast.success("Cita actualizada");
                  setEditingApptId(null);
                } catch {
                  toast.error("Error al actualizar");
                }
              }} 
              className="h-9"
            >
              {updateAppointment.isPending ? <Loader2 size={14} className="animate-spin mr-1.5" /> : null}
              Guardar cambios
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── Block Time Modal (create + edit) ─── */}
      <Dialog open={!!blockModal?.open} onOpenChange={(open) => !open && closeBlockModal()}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
              <Coffee size={18} /> {blockModal?.editingId ? "Editar bloqueo" : "Reservar tiempo personal"}
            </DialogTitle>
            <DialogDescription>
              {blockModal?.editingId
                ? "Modifica los datos del bloqueo o elimínalo definitivamente."
                : "Reserva un espacio para ti. El calendario no aceptará citas en ese horario."}
            </DialogDescription>
          </DialogHeader>

          {blockModal && (
            <div className="space-y-5 py-2">
              {/* Block type selector */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tipo de reserva</label>
                <div className="flex border rounded-xl overflow-hidden h-10">
                  {(["hours", "fullday", "range"] as const).map(t => (
                    <button
                      key={t}
                      onClick={() => setBlockModal(prev => prev && ({ ...prev, type: t }))}
                      className={`flex-1 text-xs font-semibold transition-all ${
                        blockModal.type === t ? "bg-amber-500 text-white" : "bg-card text-muted-foreground hover:bg-secondary/50"
                      } ${t !== "hours" ? "border-l" : ""}`}
                    >
                      {t === "hours" ? "Horas específicas" : t === "fullday" ? "Día completo" : "Rango de días"}
                    </button>
                  ))}
                </div>
              </div>

              {/* Hours mode */}
              {blockModal.type === "hours" && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Fecha</label>
                    <Input
                      type="date"
                      value={blockModal.date}
                      onChange={e => setBlockModal(prev => prev && ({ ...prev, date: e.target.value }))}
                      className="h-9 text-base md:text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium">Desde</label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <div className="relative">
                          <select
                            value={blockModal.startHour}
                            onChange={e => setBlockModal(prev => prev && ({ ...prev, startHour: Number(e.target.value) }))}
                            className="w-full h-9 rounded-lg border bg-background text-base md:text-sm pl-3 pr-7 appearance-none focus:outline-none focus:ring-1 focus:ring-amber-400/50"
                          >
                            {slotHourOptions.map(h => <option key={h} value={h}>{String(h).padStart(2, "0")}</option>)}
                          </select>
                          <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                        </div>
                        <div className="relative">
                          <select
                            value={blockModal.startMinute}
                            onChange={e => setBlockModal(prev => prev && ({ ...prev, startMinute: Number(e.target.value) }))}
                            className="w-full h-9 rounded-lg border bg-background text-base md:text-sm pl-3 pr-7 appearance-none focus:outline-none focus:ring-1 focus:ring-amber-400/50"
                          >
                            {[...new Set([...slotMinuteOptions, blockModal.startMinute])].sort((a, b) => a - b).map(m => <option key={m} value={m}>{String(m).padStart(2, "0")}</option>)}
                          </select>
                          <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                        </div>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium">Hasta</label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <div className="relative">
                          <select
                            value={blockModal.endHour}
                            onChange={e => setBlockModal(prev => prev && ({ ...prev, endHour: Number(e.target.value) }))}
                            className="w-full h-9 rounded-lg border bg-background text-base md:text-sm pl-3 pr-7 appearance-none focus:outline-none focus:ring-1 focus:ring-amber-400/50"
                          >
                            {slotHourOptions.map(h => <option key={h} value={h}>{String(h).padStart(2, "0")}</option>)}
                          </select>
                          <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                        </div>
                        <div className="relative">
                          <select
                            value={blockModal.endMinute}
                            onChange={e => setBlockModal(prev => prev && ({ ...prev, endMinute: Number(e.target.value) }))}
                            className="w-full h-9 rounded-lg border bg-background text-base md:text-sm pl-3 pr-7 appearance-none focus:outline-none focus:ring-1 focus:ring-amber-400/50"
                          >
                            {[...new Set([...slotMinuteOptions, blockModal.endMinute])].sort((a, b) => a - b).map(m => <option key={m} value={m}>{String(m).padStart(2, "0")}</option>)}
                          </select>
                          <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Full day mode */}
              {blockModal.type === "fullday" && (
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Fecha a bloquear</label>
                  <Input
                    type="date"
                    value={blockModal.date}
                    onChange={e => setBlockModal(prev => prev && ({ ...prev, date: e.target.value }))}
                    className="h-9 text-base md:text-sm"
                  />
                </div>
              )}

              {/* Date range mode */}
              {blockModal.type === "range" && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Desde</label>
                    <Input
                      type="date"
                      value={blockModal.startDate}
                      onChange={e => setBlockModal(prev => prev && ({ ...prev, startDate: e.target.value }))}
                      className="h-9 text-base md:text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Hasta</label>
                    <Input
                      type="date"
                      value={blockModal.endDate}
                      onChange={e => setBlockModal(prev => prev && ({ ...prev, endDate: e.target.value }))}
                      className="h-9 text-base md:text-sm"
                    />
                  </div>
                </div>
              )}

              {/* Reason */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-muted-foreground">Motivo <span className="text-xs font-normal">(opcional)</span></label>
                <Input
                  value={blockModal.reason}
                  onChange={e => setBlockModal(prev => prev && ({ ...prev, reason: e.target.value }))}
                  placeholder="Ej: Vacaciones, cita personal, almuerzo..."
                  className="h-9 text-base md:text-sm"
                />
              </div>
            </div>
          )}

          <DialogFooter className="flex-row items-center gap-2 flex-wrap">
            {blockModal?.editingId && (
              <Button
                variant="ghost"
                onClick={async () => {
                  if (!blockModal.editingId) return;
                  try {
                    await deleteBlockedSlotMut.mutateAsync({ id: blockModal.editingId, name: blockModal.reason || "Bloqueo" });
                    toast.success("Bloqueo eliminado");
                    setSelectedBlockId(null);
                    closeBlockModal();
                  } catch {
                    toast.error("Error al eliminar bloqueo");
                  }
                }}
                disabled={deleteBlockedSlotMut.isPending}
                className="h-9 text-destructive hover:text-destructive hover:bg-destructive/10 mr-auto"
              >
                <Trash2 size={14} className="mr-1.5" /> Eliminar
              </Button>
            )}
            <Button variant="outline" onClick={closeBlockModal} className="h-9">Cancelar</Button>
            <Button
              onClick={saveBlock}
              disabled={!selectedCalendar || createBlockedSlot.isPending || updateBlockedSlotMut.isPending}
              className="h-9 bg-amber-500 hover:bg-amber-600 text-white"
            >
              <Coffee size={14} className="mr-1.5" /> {blockModal?.editingId ? "Guardar cambios" : "Reservar tiempo"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
    </>
  );
};

export default CrmCalendar;

