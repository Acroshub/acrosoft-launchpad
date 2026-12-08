// Vistas Día / Semana / Mes del calendario. Las usan el CRM (CrmCalendar) y el link público de solo lectura
// (pages/CalendarPublicView), por eso este archivo no importa hooks de datos ni el cliente de Supabase.
import { ChevronLeft, ChevronRight, Plus, Coffee } from "lucide-react";
import type { CrmGoogleEvent } from "@/lib/supabase";
import type { WeeklySchedule } from "@/components/shared/WeeklySchedulePicker";

export type ViewMode = "day" | "week" | "month";

// ─── Blocked Slots ────────────────────────────────────────────
export interface BlockedSlot {
  id: string;
  type: "hours" | "fullday" | "range";
  reason: string;
  date?: string;
  startHour?: number;
  startMinute?: number;
  endHour?: number;
  endMinute?: number;
  startDate?: string;
  endDate?: string;
}

export function isHourBlocked(blocked: BlockedSlot[], dayKey: string, hour: number): BlockedSlot | undefined {
  return blocked.find(b => {
    if (b.type === "hours" && b.date === dayKey && b.startHour !== undefined && b.endHour !== undefined) {
      // Hour row is blocked if the block overlaps with [hour:00, hour+1:00)
      const hourStart  = hour * 60;
      const hourEnd    = (hour + 1) * 60;
      const startTotal = b.startHour * 60 + (b.startMinute ?? 0);
      const endTotal   = b.endHour   * 60 + (b.endMinute   ?? 0);
      return hourStart < endTotal && hourEnd > startTotal;
    }
    if (b.type === "fullday" && b.date === dayKey) return true;
    if (b.type === "range" && b.startDate && b.endDate) {
      return dayKey >= b.startDate && dayKey <= b.endDate;
    }
    return false;
  });
}

export function formatBlockRange(b: BlockedSlot): string {
  if (b.type !== "hours" || b.startHour == null || b.endHour == null) return "";
  const sh = String(b.startHour).padStart(2, "0");
  const sm = String(b.startMinute ?? 0).padStart(2, "0");
  const eh = String(b.endHour).padStart(2, "0");
  const em = String(b.endMinute ?? 0).padStart(2, "0");
  return `${sh}:${sm}–${eh}:${em}`;
}

export function isSlotBlockedAt(blocked: BlockedSlot[], dayKey: string, hour: number, minute: number): BlockedSlot | undefined {
  const slotStart = hour * 60 + minute;
  return blocked.find(b => {
    if (b.type === "hours" && b.date === dayKey && b.startHour !== undefined && b.endHour !== undefined) {
      const startTotal = b.startHour * 60 + (b.startMinute ?? 0);
      const endTotal   = b.endHour   * 60 + (b.endMinute   ?? 0);
      return slotStart >= startTotal && slotStart < endTotal;
    }
    if (b.type === "fullday" && b.date === dayKey) return true;
    if (b.type === "range" && b.startDate && b.endDate) {
      return dayKey >= b.startDate && dayKey <= b.endDate;
    }
    return false;
  });
}

function isDayBlocked(blocked: BlockedSlot[], dayKey: string): BlockedSlot | undefined {
  return blocked.find(b => {
    if (b.type === "fullday" && b.date === dayKey) return true;
    if (b.type === "range" && b.startDate && b.endDate) {
      return dayKey >= b.startDate && dayKey <= b.endDate;
    }
    return false;
  });
}


// ─── Availability helpers ─────────────────────────────────────

const SCHEDULE_KEY = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

const amPmToMinutes = (t: string): number => {
  const [timePart, period] = t.split(" ");
  const [h, m] = timePart.split(":").map(Number);
  const h24 = period === "AM" ? (h === 12 ? 0 : h) : (h === 12 ? 12 : h + 12);
  return h24 * 60 + (m || 0);
};

export const isSlotAvailable = (avail: WeeklySchedule | null | undefined, dayOfWeek: number, hour: number, minute: number, duration = 0): boolean => {
  if (!avail) return true;
  const dayKey = SCHEDULE_KEY[dayOfWeek];
  const day = avail[dayKey];
  if (!day || !day.open) return false;
  const totalMin = hour * 60 + minute;
  return day.slots.some((slot) => totalMin >= amPmToMinutes(slot.from) && totalMin + duration <= amPmToMinutes(slot.to));
};

// ─── Status styles ────────────────────────────────────────────

export const statusStyles: Record<string, string> = {
  "Confirmada": "bg-primary/10 text-primary border-primary/20",
  "Pendiente":  "bg-amber-50 text-amber-700 border-amber-200",
  "Cancelada":  "bg-destructive/10 text-destructive border-destructive/20",
  "Completada": "bg-muted text-muted-foreground border-border",
};

export const DAYS_ES   = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
export const MONTHS_ES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
export function availabilityHourRange(avail: WeeklySchedule | null | undefined): { min: number; max: number } {
  const DEFAULT = { min: 7, max: 20 };
  if (!avail) return DEFAULT;
  let min = 24, max = 0;
  for (const key of SCHEDULE_KEY) {
    const day = (avail as any)[key];
    if (!day?.open || !Array.isArray(day.slots)) continue;
    for (const slot of day.slots as { from: string; to: string }[]) {
      const fromMin = amPmToMinutes(slot.from);
      const toMin   = amPmToMinutes(slot.to);
      min = Math.min(min, Math.floor(fromMin / 60));
      max = Math.max(max, Math.ceil(toMin / 60));
    }
  }
  return min < max ? { min, max } : DEFAULT;
}

const buildSlots = (interval: number, avail?: WeeklySchedule | null): { hour: number; minute: number }[] => {
  const { min, max } = availabilityHourRange(avail);
  const slots: { hour: number; minute: number }[] = [];
  const step = interval > 0 ? interval : 60;
  for (let total = min * 60; total < max * 60; total += step) {
    slots.push({ hour: Math.floor(total / 60), minute: total % 60 });
  }
  return slots;
};

export const minutesForInterval = (interval: number): number[] => {
  if (interval === 15) return [0, 15, 30, 45];
  if (interval === 30) return [0, 30];
  if (interval === 60) return [0];
  return [0, 15, 30, 45];
};


export function startOfWeek(date: Date) {
  const d = new Date(date);
  const day = d.getDay() || 7; // Sunday = 7, not 0
  d.setDate(d.getDate() - day + 1); // Monday
  return d;
}

export function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() &&
         a.getMonth() === b.getMonth() &&
         a.getDate() === b.getDate();
}

export function dateKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// DAY VIEW
const ROW_HEIGHT_DAY = 56;

export const DayView = ({
  current, onSelect, selected, onSlotClick, onBlockClick, blocked, appointments, availability, interval, googleEvents = [], onGoogleEventClick, readOnly = false,
}: { current: Date; onSelect: (id: string) => void; selected: string | null; onSlotClick: (date: string, hour: number, minute: number) => void; onBlockClick: (blk: BlockedSlot) => void; blocked: BlockedSlot[]; appointments: any[]; availability?: WeeklySchedule | null; interval: number; googleEvents?: CrmGoogleEvent[]; onGoogleEventClick?: (evt: CrmGoogleEvent) => void; readOnly?: boolean }) => {
  const key = dateKey(current);
  // Excluir canceladas del slot view — el slot queda visualmente libre
  const dayAppts = appointments.filter((a) => a.date === key && a.rawStatus !== "cancelled");
  const dow = current.getDay();
  const slots = buildSlots(interval, availability);
  const firstSlotMin = slots.length ? slots[0].hour * 60 + slots[0].minute : 0;
  const pxPerMin = ROW_HEIGHT_DAY / interval;
  const totalHeight = slots.length * ROW_HEIGHT_DAY;

  // Left offset for overlays: px-5 (20px) + w-12 (48px) + gap-4 (16px) = 84px
  const OVERLAY_LEFT = 84;
  const OVERLAY_RIGHT = 20;

  const dayBlockedSlot = isDayBlocked(blocked, key);
  const gridEndMin = slots.length ? slots[slots.length - 1].hour * 60 + slots[slots.length - 1].minute + interval : 24 * 60;
  // Google events for this day — filter by LOCAL date, show only those that overlap the visible grid
  const dayGoogleEvents = googleEvents.filter(e => {
    const d = new Date(e.start_at);
    if (`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}` !== key) return false;
    const eStartMin = d.getHours() * 60 + d.getMinutes();
    const eEndMin   = new Date(e.end_at).getHours() * 60 + new Date(e.end_at).getMinutes();
    return eEndMin > firstSlotMin && eStartMin < gridEndMin;
  });

  return (
    <div className="bg-card border rounded-2xl overflow-hidden">
      <div className={`relative ${dayBlockedSlot ? "bg-amber-50/60 dark:bg-amber-900/20" : ""}`} style={{ height: totalHeight }}>

        {/* Background grid rows — labels + click targets */}
        {slots.map(({ hour, minute }, idx) => {
          const slotMin = hour * 60 + minute;
          const isOccupied = dayAppts.some((a) => {
            const aStart = a.hour * 60 + (a.minute ?? 0);
            return slotMin >= aStart && slotMin < aStart + (a.duration_min ?? interval);
          });
          const isBlockedHere = isSlotBlockedAt(blocked, key, hour, minute);
          const isGoogleBlocked = dayGoogleEvents.some(e => {
            const eStart = new Date(e.start_at);
            const eEnd   = new Date(e.end_at);
            const eStartMin = eStart.getHours() * 60 + eStart.getMinutes();
            const eEndMin   = eEnd.getHours()   * 60 + eEnd.getMinutes();
            return slotMin + interval > eStartMin && slotMin < eEndMin;
          });
          const unavailable = !isOccupied && !isBlockedHere && !isGoogleBlocked && !isSlotAvailable(availability, dow, hour, minute, interval);
          const canClick = !readOnly && !isOccupied && !isBlockedHere && !isGoogleBlocked && !unavailable && !dayBlockedSlot;
          const label = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;

          return (
            <div
              key={`${hour}-${minute}`}
              style={{ top: idx * ROW_HEIGHT_DAY, height: ROW_HEIGHT_DAY }}
              className={`absolute left-0 right-0 flex items-start gap-4 px-5 pt-2 border-b ${
                unavailable ? "bg-slate-200/80 dark:bg-slate-700/60" : ""
              } ${canClick ? "cursor-pointer hover:bg-primary/5 group" : ""}`}
              onClick={canClick ? () => onSlotClick(key, hour, minute) : undefined}
            >
              <span className={`text-xs w-12 shrink-0 font-mono ${unavailable ? "text-muted-foreground/40" : "text-muted-foreground/60"}`}>
                {label}
              </span>
              {canClick && (
                <div className="flex-1 flex items-center h-full">
                  <Plus size={12} className="text-primary/0 group-hover:text-primary/40 transition-colors" />
                </div>
              )}
            </div>
          );
        })}

        {/* Fullday / range block banner — clickable to manage */}
        {dayBlockedSlot && (
          <button
            type="button"
            onClick={() => onBlockClick(dayBlockedSlot)}
            className="absolute inset-x-0 top-0 z-10 flex items-center gap-2 px-5 py-1.5 bg-amber-200/70 dark:bg-amber-800/50 border-b border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs hover:bg-amber-300/70 dark:hover:bg-amber-700/50 transition-colors"
          >
            <Coffee size={12} className="shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="font-semibold">{dayBlockedSlot.reason || "Día bloqueado"}</span>
            <span className="ml-auto text-amber-700/70 dark:text-amber-300/70">
              {dayBlockedSlot.type === "fullday" ? "Día completo" : `${dayBlockedSlot.startDate} – ${dayBlockedSlot.endDate}`}
            </span>
          </button>
        )}

        {/* Blocked "hours" overlays — span exact minutes */}
        {blocked
          .filter((b) => b.type === "hours" && b.date === key && b.startHour != null && b.endHour != null)
          .map((blk) => {
            const startMin = blk.startHour! * 60 + (blk.startMinute ?? 0);
            const endMin   = blk.endHour!   * 60 + (blk.endMinute   ?? 0);
            const top    = (startMin - firstSlotMin) * pxPerMin;
            const height = (endMin - startMin) * pxPerMin;
            if (height <= 0) return null;
            return (
              <button
                key={blk.id}
                type="button"
                onClick={() => onBlockClick(blk)}
                style={{ top: Math.max(0, top), height: Math.max(height, 32), left: OVERLAY_LEFT, right: OVERLAY_RIGHT }}
                className="absolute rounded-xl px-3 py-1.5 bg-amber-100 dark:bg-amber-900/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 flex items-center gap-2 text-xs hover:bg-amber-200 dark:hover:bg-amber-800/60 transition-colors text-left z-10 overflow-hidden"
              >
                <Coffee size={13} className="shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="font-semibold truncate">{blk.reason || "Reservado"}</span>
                <span className="ml-auto font-mono text-[10px] text-amber-700/80 dark:text-amber-300/80 shrink-0">{formatBlockRange(blk)}</span>
              </button>
            );
          })}

        {/* Google Calendar event overlays — clickable, clipped to visible grid */}
        {dayGoogleEvents.map((evt) => {
          const eStart = new Date(evt.start_at);
          const eEnd   = new Date(evt.end_at);
          const startMin = eStart.getHours() * 60 + eStart.getMinutes();
          const endMin   = eEnd.getHours()   * 60 + eEnd.getMinutes();
          const visStart = Math.max(startMin, firstSlotMin);
          const visEnd   = Math.min(endMin, gridEndMin);
          const top    = (visStart - firstSlotMin) * pxPerMin;
          const height = Math.max((visEnd - visStart) * pxPerMin, 28);
          return (
            <button
              key={evt.id}
              type="button"
              onClick={(e) => { e.stopPropagation(); onGoogleEventClick?.(evt); }}
              style={{ top, height, left: OVERLAY_LEFT, right: OVERLAY_RIGHT }}
              className="absolute rounded-xl px-3 py-1 bg-slate-100 dark:bg-slate-800/70 border border-slate-300 dark:border-slate-600 flex items-center gap-2 text-xs z-10 overflow-hidden cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-700/80 transition-colors text-left"
              title={evt.title ?? "Evento de Google Calendar"}
            >
              <img src="https://www.gstatic.com/images/branding/product/1x/calendar_2020q4_16dp.png" alt="GCal" className="w-3.5 h-3.5 shrink-0" />
              <span className="font-medium text-slate-600 dark:text-slate-300 truncate">{evt.title ?? "Evento"}</span>
            </button>
          );
        })}

        {/* Appointment overlays — span exact duration */}
        {dayAppts.map((appt) => {
          const isAI = appt.source === "ai_agent";
          const startMin    = appt.hour * 60 + (appt.minute ?? 0);
          const durationMin = appt.duration_min ?? interval;
          const top    = Math.max(0, (startMin - firstSlotMin) * pxPerMin);
          const height = durationMin * pxPerMin;
          const isSelected = selected === appt.id;
          return (
            <button
              key={appt.id}
              onClick={() => onSelect(isSelected ? "" : appt.id)}
              style={{ top, height: Math.max(height, 36), left: OVERLAY_LEFT, right: OVERLAY_RIGHT }}
              className={`absolute rounded-xl px-3 py-1.5 border transition-all text-xs text-left z-20 overflow-hidden ${
                isSelected
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-primary/20 border-primary/30 hover:bg-primary/30"
              }`}
            >
              <p className="font-medium leading-tight flex items-center gap-1.5">
                <span className="font-mono opacity-70">{appt.time}</span>
                <span className="truncate">{appt.name}</span>
                {isAI && <span className="shrink-0 text-[8px] font-bold bg-primary/30 text-primary px-1 py-0.5 rounded">IA</span>}
              </p>
              {height > 44 && appt.notes && (
                <p className="opacity-75 mt-0.5 truncate text-[11px]">{appt.notes}</p>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

// WEEK VIEW
const ROW_HEIGHT_WEEK = 52;

export const WeekView = ({
  current, onSelect, selected, onSlotClick, onBlockClick, blocked, appointments, availability, interval, googleEvents = [], onGoogleEventClick, readOnly = false,
}: { current: Date; onSelect: (id: string) => void; selected: string | null; onSlotClick: (date: string, hour: number, minute: number) => void; onBlockClick: (blk: BlockedSlot) => void; blocked: BlockedSlot[]; appointments: any[]; availability?: WeeklySchedule | null; interval: number; googleEvents?: CrmGoogleEvent[]; onGoogleEventClick?: (evt: CrmGoogleEvent) => void; readOnly?: boolean }) => {
  const monday = startOfWeek(current);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d;
  });
  const slots = buildSlots(interval, availability);
  const firstSlotMin = slots.length ? slots[0].hour * 60 + slots[0].minute : 0;
  const gridEndMinW = slots.length ? slots[slots.length - 1].hour * 60 + slots[slots.length - 1].minute + interval : 24 * 60;
  const pxPerMin = ROW_HEIGHT_WEEK / interval;
  const totalHeight = slots.length * ROW_HEIGHT_WEEK;

  return (
    <div className="bg-card border rounded-2xl overflow-hidden">
      {/* Header row */}
      <div className="flex border-b">
        <div className="w-8 lg:w-14 shrink-0 border-r" />
        {weekDays.map((day) => {
          const isToday = sameDay(day, new Date());
          const dayBlk = isDayBlocked(blocked, dateKey(day));
          return (
            <div
              key={day.toISOString()}
              className={`flex-1 px-1 py-2 text-center border-r last:border-r-0 ${dayBlk ? "bg-amber-100/60" : ""}`}
            >
              <p className="text-[9px] text-muted-foreground uppercase tracking-wide leading-none">{DAYS_ES[day.getDay()]}</p>
              <div className={`mt-1 w-6 h-6 mx-auto flex items-center justify-center rounded-full text-xs font-semibold ${
                isToday ? "bg-primary text-primary-foreground" : "text-foreground"
              }`}>
                {day.getDate()}
              </div>
            </div>
          );
        })}
      </div>

      {/* Body */}
      <div className="flex" style={{ height: totalHeight }}>
        {/* Time gutter */}
        <div className="w-8 lg:w-14 shrink-0 border-r relative" style={{ height: totalHeight }}>
          {slots.map(({ hour, minute }, idx) => (
            <div
              key={`label-${hour}-${minute}`}
              style={{ top: idx * ROW_HEIGHT_WEEK, height: ROW_HEIGHT_WEEK }}
              className="absolute left-0 right-0 border-b px-1 pt-1.5 text-right"
            >
              {minute === 0 && (
                <span className="text-[9px] text-muted-foreground/60 font-mono">
                  {String(hour).padStart(2, "0")}
                </span>
              )}
            </div>
          ))}
        </div>

        {/* Day columns */}
        {weekDays.map((day) => {
          const key = dateKey(day);
          // Excluir canceladas del slot view — el slot queda visualmente libre
          const dayAppts = appointments.filter((a) => a.date === key && a.rawStatus !== "cancelled");
          const dayBlk = isDayBlocked(blocked, key);
          const isToday = sameDay(day, new Date());

          return (
            <div
              key={key}
              className={`flex-1 border-r last:border-r-0 relative ${
                dayBlk ? "bg-amber-50/60" : isToday ? "bg-primary/5" : ""
              }`}
              style={{ height: totalHeight }}
            >
              {/* Background grid rows — click targets */}
              {slots.map(({ hour, minute }, idx) => {
                const slotMin = hour * 60 + minute;
                const isOccupied = dayAppts.some((a) => {
                  const aStart = a.hour * 60 + (a.minute ?? 0);
                  return slotMin >= aStart && slotMin < aStart + (a.duration_min ?? interval);
                });
                const isBlockedHere = isSlotBlockedAt(blocked, key, hour, minute);
                const slotMin2 = hour * 60 + minute;
                const isGoogleBlocked = googleEvents.some(e => {
                  const eStart = new Date(e.start_at);
                  const localKey2 = `${eStart.getFullYear()}-${String(eStart.getMonth()+1).padStart(2,"0")}-${String(eStart.getDate()).padStart(2,"0")}`;
                  if (localKey2 !== key) return false;
                  const eEnd = new Date(e.end_at);
                  const eStartMin = eStart.getHours() * 60 + eStart.getMinutes();
                  const eEndMin   = eEnd.getHours()   * 60 + eEnd.getMinutes();
                  return slotMin2 + interval > eStartMin && slotMin2 < eEndMin;
                });
                const unavailable = !isOccupied && !isBlockedHere && !isGoogleBlocked && !isSlotAvailable(availability, day.getDay(), hour, minute, interval);
                const canClick = !readOnly && !isOccupied && !isBlockedHere && !isGoogleBlocked && !unavailable && !dayBlk;

                return (
                  <div
                    key={`${hour}-${minute}`}
                    style={{ top: idx * ROW_HEIGHT_WEEK, height: ROW_HEIGHT_WEEK }}
                    className={`absolute left-0 right-0 border-b ${
                      unavailable ? "bg-slate-200/80 dark:bg-slate-700/60" : ""
                    } ${canClick ? "hover:bg-primary/5 cursor-pointer group" : ""}`}
                    onClick={canClick ? () => onSlotClick(key, hour, minute) : undefined}
                  >
                    {canClick && (
                      <div className="h-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <Plus size={11} className="text-primary/50" />
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Blocked "hours" overlays */}
              {blocked
                .filter((b) => b.type === "hours" && b.date === key && b.startHour != null && b.endHour != null)
                .map((blk) => {
                  const startMin = blk.startHour! * 60 + (blk.startMinute ?? 0);
                  const endMin   = blk.endHour!   * 60 + (blk.endMinute   ?? 0);
                  const top    = (startMin - firstSlotMin) * pxPerMin;
                  const height = (endMin - startMin) * pxPerMin;
                  if (height <= 0) return null;
                  return (
                    <button
                      key={blk.id}
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onBlockClick(blk); }}
                      style={{ top: Math.max(0, top), height: Math.max(height, 20), left: 1, right: 1 }}
                      className="absolute rounded-md flex items-start justify-center gap-1 px-1 py-1 bg-amber-100 border border-amber-200 text-amber-800 hover:bg-amber-200 transition-colors z-10 overflow-hidden"
                      title={blk.reason || "Bloqueo"}
                    >
                      <Coffee size={9} className="shrink-0 mt-0.5 text-amber-600" />
                      {height > 28 && (
                        <span className="hidden lg:block text-[10px] font-semibold leading-tight truncate">{blk.reason || "Reservado"}</span>
                      )}
                    </button>
                  );
                })}

              {/* Google Calendar event overlays — clickable, clipped to visible grid */}
              {googleEvents
                .filter(e => {
                  const d = new Date(e.start_at);
                  if (`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}` !== key) return false;
                  const eStartMin = d.getHours() * 60 + d.getMinutes();
                  const eEndMin   = new Date(e.end_at).getHours() * 60 + new Date(e.end_at).getMinutes();
                  return eEndMin > firstSlotMin && eStartMin < gridEndMinW;
                })
                .map(evt => {
                  const eStart = new Date(evt.start_at);
                  const eEnd   = new Date(evt.end_at);
                  const startMin = eStart.getHours() * 60 + eStart.getMinutes();
                  const endMin   = eEnd.getHours()   * 60 + eEnd.getMinutes();
                  const visStart = Math.max(startMin, firstSlotMin);
                  const visEnd   = Math.min(endMin, gridEndMinW);
                  const top    = (visStart - firstSlotMin) * pxPerMin;
                  const height = Math.max((visEnd - visStart) * pxPerMin, 20);
                  return (
                    <button
                      key={evt.id}
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onGoogleEventClick?.(evt); }}
                      style={{ top, height, left: 1, right: 1 }}
                      className="absolute rounded-md flex items-start justify-center gap-1 px-1 py-1 bg-slate-200/80 border border-slate-300 z-10 overflow-hidden cursor-pointer hover:bg-slate-300/80 transition-colors text-left w-full"
                      title={evt.title ?? "Evento de Google Calendar"}
                    >
                      <img src="https://www.gstatic.com/images/branding/product/1x/calendar_2020q4_16dp.png" alt="" className="w-3 h-3 shrink-0 mt-0.5" />
                      {height > 28 && (
                        <span className="hidden lg:block text-[10px] font-medium leading-tight truncate text-slate-600">{evt.title ?? "Evento"}</span>
                      )}
                    </button>
                  );
                })}

              {/* Appointment overlays — span exact duration */}
              {dayAppts.map((appt) => {
                const isAI = appt.source === "ai_agent";
                const startMin    = appt.hour * 60 + (appt.minute ?? 0);
                const durationMin = appt.duration_min ?? interval;
                const top    = Math.max(0, (startMin - firstSlotMin) * pxPerMin);
                const height = durationMin * pxPerMin;
                const isSelected = selected === appt.id;
                return (
                  <button
                    key={appt.id}
                    onClick={(e) => { e.stopPropagation(); onSelect(isSelected ? "" : appt.id); }}
                    style={{ top, height: Math.max(height, 20), left: 1, right: 1 }}
                    className={`absolute rounded-md border transition-all z-20 overflow-hidden text-left ${
                      isSelected
                        ? "bg-primary border-primary"
                        : "bg-primary/25 border-primary/40 hover:bg-primary/35"
                    }`}
                  >
                    {/* Desktop: show time + name */}
                    <div className="hidden lg:block px-1.5 py-1 text-[10px]">
                      <p className={`font-semibold truncate leading-tight flex items-center gap-0.5 ${isSelected ? "text-primary-foreground" : "text-primary"}`}>
                        {appt.time}
                        {isAI && <span className="text-[7px] font-bold bg-primary/40 px-0.5 rounded shrink-0">IA</span>}
                      </p>
                      {height > 36 && <p className={`truncate leading-tight ${isSelected ? "text-primary-foreground/80" : "text-primary/80"}`}>{appt.name}</p>}
                    </div>
                    {/* Mobile: avatar circle with initial + AI dot */}
                    <div className="lg:hidden w-full h-full flex items-start justify-center pt-0.5">
                      <div className={`w-4 h-4 rounded-full flex items-center justify-center text-[7px] font-bold shrink-0 ${isSelected ? "bg-primary-foreground/30 text-primary-foreground" : getAvatarColor(appt.name)}`}>
                        {appt.name.charAt(0).toUpperCase()}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// MONTH VIEW
export const MonthView = ({
  current, onSelect, selected, onBlockClick, selectedBlockId, blocked, appointments,
}: { current: Date; onSelect: (id: string) => void; selected: string | null; onBlockClick: (blk: BlockedSlot) => void; selectedBlockId: string | null; blocked: BlockedSlot[]; appointments: any[] }) => {
  const year  = current.getFullYear();
  const month = current.getMonth();

  const firstDay   = new Date(year, month, 1);
  const lastDay    = new Date(year, month + 1, 0);
  const startOffset = (firstDay.getDay() + 6) % 7; // 0=Monday offset
  const totalCells  = Math.ceil((startOffset + lastDay.getDate()) / 7) * 7;

  const cells = Array.from({ length: totalCells }, (_, i) => {
    const dayNum = i - startOffset + 1;
    if (dayNum < 1 || dayNum > lastDay.getDate()) return null;
    return new Date(year, month, dayNum);
  });

  return (
    <div className="bg-card border rounded-2xl overflow-hidden">
      {/* Day headers */}
      <div className="grid grid-cols-7 border-b">
        {["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"].map((d) => (
          <div key={d} className="py-2.5 text-center text-[10px] font-semibold text-muted-foreground uppercase tracking-wide border-r last:border-r-0">
            {d}
          </div>
        ))}
      </div>

      {/* Day cells */}
      <div className="grid grid-cols-7">
        {cells.map((day, i) => {
          if (!day) return <div key={i} className="min-h-[90px] border-r border-b last:border-r-0 bg-secondary/10" />;
          const key = dateKey(day);
          const dayAppts = appointments.filter((a) => a.date === key);
          const isToday = sameDay(day, new Date());
          const dayBlk = isDayBlocked(blocked, key);

          return (
            <div key={key} className={`min-h-[90px] p-2 border-r border-b last:border-r-0 ${
              dayBlk ? "bg-amber-100 dark:bg-amber-900/40" : isToday ? "bg-primary/10" : ""
            }`}>
              <div className="flex items-center justify-between mb-1.5">
                <p className={`text-xs font-semibold w-6 h-6 flex items-center justify-center rounded-full ${
                  isToday ? "bg-primary text-primary-foreground" : "text-foreground"
                }`}>
                  {day.getDate()}
                </p>
                {dayBlk && <Coffee size={12} className="text-amber-500 dark:text-amber-400" />}
              </div>
              <div className="space-y-1">
                {dayBlk && (
                  <button
                    onClick={() => onBlockClick(dayBlk)}
                    className={`w-full rounded px-1.5 py-1 text-[9px] text-amber-900 dark:text-amber-100 border flex items-center justify-center gap-1.5 truncate transition-colors ${
                      selectedBlockId === dayBlk.id
                        ? "bg-amber-400 dark:bg-amber-600 border-amber-500 dark:border-amber-500"
                        : "bg-amber-100 dark:bg-amber-900/40 border-amber-200/40 dark:border-amber-800/60 hover:bg-amber-200 dark:hover:bg-amber-800/60"
                    }`}
                  >
                    <Coffee size={10} className="shrink-0 text-amber-600 dark:text-amber-400" />
                    <span className="truncate">{dayBlk.reason || "Reservado"}</span>
                  </button>
                )}
                {dayAppts.slice(0, dayBlk ? 2 : 3).map((a) => (
                  <button
                    key={a.id}
                    onClick={() => onSelect(a.id === selected ? "" : a.id)}
                    className={`w-full text-left rounded px-1.5 py-1 text-[10px] truncate border transition-all ${
                      selected === a.id
                        ? "bg-primary text-primary-foreground border-primary font-semibold"
                        : "bg-primary/5 border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {a.time} {a.name}
                  </button>
                ))}
                {dayAppts.length > (dayBlk ? 2 : 3) && (
                  <p className="text-[10px] text-muted-foreground px-1">+{dayAppts.length - (dayBlk ? 2 : 3)} más</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const AVATAR_COLORS = [
  "bg-blue-100 text-blue-700",
  "bg-violet-100 text-violet-700",
  "bg-emerald-100 text-emerald-700",
  "bg-amber-100 text-amber-700",
  "bg-rose-100 text-rose-700",
  "bg-cyan-100 text-cyan-700",
  "bg-orange-100 text-orange-700",
  "bg-pink-100 text-pink-700",
];

export function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

// ─── MobileMonthStrip ────────────────────────────────────────

interface MobileMonthStripProps {
  current: Date;
  setCurrent: (d: Date) => void;
  appointments: any[];
}

export const MobileMonthStrip = ({ current, setCurrent, appointments }: MobileMonthStripProps) => {
  // Semana actual centrada en `current`
  const monday = startOfWeek(current);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d;
  });

  const todayDate = new Date();

  const goWeek = (dir: 1 | -1) => {
    const d = new Date(current);
    d.setDate(d.getDate() + dir * 7);
    setCurrent(d);
  };

  return (
    <div className="bg-card border-b flex items-center gap-1 px-2 py-2 h-[72px]">
      <button
        onClick={() => goWeek(-1)}
        className="w-8 h-8 flex items-center justify-center rounded-full text-muted-foreground hover:bg-secondary transition-colors shrink-0"
      >
        <ChevronLeft size={16} />
      </button>

      <div className="flex-1 flex items-center justify-around">
        {weekDays.map((day) => {
          const isSelected = sameDay(day, current);
          const isToday2   = sameDay(day, todayDate);
          const key        = dateKey(day);
          const hasAppts   = appointments.some(a => a.date === key);

          return (
            <button
              key={key}
              onClick={() => setCurrent(day)}
              className="flex flex-col items-center gap-0.5 w-9"
            >
              <span className={`text-[10px] font-medium ${isSelected ? "text-primary" : "text-muted-foreground"}`}>
                {DAYS_ES[day.getDay()]}
              </span>
              <span className={`w-7 h-7 flex items-center justify-center rounded-full text-sm font-semibold transition-all ${
                isSelected
                  ? "bg-primary text-primary-foreground"
                  : isToday2
                  ? "text-primary font-bold"
                  : "text-foreground"
              }`}>
                {day.getDate()}
              </span>
              <span className={`w-1 h-1 rounded-full transition-all ${
                isSelected && hasAppts
                  ? "bg-white/70"
                  : !isSelected && isToday2
                  ? "bg-primary"
                  : !isSelected && hasAppts
                  ? "bg-muted-foreground/40"
                  : "bg-transparent"
              }`} />
            </button>
          );
        })}
      </div>

      <button
        onClick={() => goWeek(1)}
        className="w-8 h-8 flex items-center justify-center rounded-full text-muted-foreground hover:bg-secondary transition-colors shrink-0"
      >
        <ChevronRight size={16} />
      </button>
    </div>
  );
};
