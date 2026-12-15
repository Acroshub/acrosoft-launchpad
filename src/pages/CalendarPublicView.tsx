import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronLeft, ChevronRight, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/lib/supabase";
import {
  DayView, WeekView, MonthView, MobileMonthStrip,
  DAYS_ES, MONTHS_ES, dateKey, sameDay, startOfWeek,
  type BlockedSlot, type ViewMode,
} from "@/components/crm/calendarViews";
import AppointmentDataText from "@/components/crm/AppointmentDataText";
import type { WeeklySchedule } from "@/components/shared/WeeklySchedulePicker";
import { buildAppointmentText, type FormAnswer } from "../../supabase/functions/_shared/appointment-answers";

// /calendario/:token y /c/:code (la versión corta del mismo link) — vista pública de SOLO LECTURA de un calendario del CRM (Edge Function calendar-public-view).
// Con el link y la contraseña del calendario se ven las citas y se copian sus datos. No permite crear, editar ni borrar.

/** Se vuelve a pedir cada 2 min (y al volver a la pestaña) para que aparezcan las citas nuevas. */
const REFRESH_MS = 2 * 60 * 1000;

interface PublicAppointment {
  id: string;
  date: string;
  hour: number;
  minute: number;
  duration_min: number | null;
  name: string;
  answers: FormAnswer[];
}

interface PublicData {
  calendar: {
    name: string | null;
    businessName: string | null;
    logoUrl: string | null;
    duration_min: number | null;
    availability: WeeklySchedule | null;
    timezone: string | null;
    language: string | null;
  };
  appointments: PublicAppointment[];
  blockedSlots: {
    id: string; type: BlockedSlot["type"]; date: string | null;
    start_hour: number | null; start_minute: number | null; end_hour: number | null; end_minute: number | null;
    range_start: string | null; range_end: string | null;
  }[];
}

class InvalidLink extends Error {}

type Brand = Pick<PublicData["calendar"], "name" | "businessName" | "logoUrl">;

class PasswordRequired extends Error {
  constructor(readonly brand: Brand | null) { super("password_required"); }
}

/** La sesión del dispositivo (30 días). Si el navegador no deja guardarla, solo se pierde al cerrar la página. */
const sessionKey = (token: string) => `calendar_view_session:${token}`;
const readSession = (token: string) => {
  try { return localStorage.getItem(sessionKey(token)); } catch { return null; }
};
const saveSession = (token: string, session: string) => {
  try { localStorage.setItem(sessionKey(token), session); } catch { /* modo privado */ }
};

const statusOf = (error: unknown) => (error as { context?: { status?: number } }).context?.status;

const Logo = ({ url }: { url: string | null | undefined }) => url
  ? <img src={url} alt="" className="w-10 h-10 rounded-xl object-cover shrink-0" />
  : <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0"><CalendarDays size={18} className="text-primary" /></div>;

/** Cómo se identifica el link ante la función: el token largo o el código corto. */
type LinkKey = { token: string } | { code: string };

const PasswordGate = ({ link, brand, onUnlocked }: { link: LinkKey; brand: Brand | null; onUnlocked: (session: string) => void }) => {
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!password || sending) return;
    setSending(true);
    setMessage("");
    const { data, error } = await supabase.functions.invoke("calendar-public-view", { body: { action: "unlock", ...link, password } });
    setSending(false);
    if (!error && data?.session) return onUnlocked(data.session);
    const status = error ? statusOf(error) : undefined;
    setMessage(status === 401 ? "Contraseña incorrecta"
      : status === 429 ? "Demasiados intentos. Espera 15 minutos."
      : status === 404 ? "Este link ya no está disponible"
      : "No se pudo comprobar. Revisa tu conexión.");
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-6 bg-background">
      <form onSubmit={submit} className="w-full max-w-xs bg-card border rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-3">
          <Logo url={brand?.logoUrl} />
          <div className="min-w-0">
            <h1 className="text-sm font-semibold truncate">{brand?.businessName || brand?.name || "Calendario"}</h1>
            <p className="text-xs text-muted-foreground">Ingresa la contraseña</p>
          </div>
        </div>
        <Input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-label="Contraseña"
          placeholder="Contraseña"
          autoComplete="current-password"
          autoFocus
          className="h-10 text-base md:text-sm"
        />
        {message && <p role="alert" className="text-xs text-destructive">{message}</p>}
        <Button type="submit" disabled={!password || sending} className="w-full h-10 rounded-xl">
          {sending && <Loader2 size={14} className="animate-spin mr-2" />}
          Ver calendario
        </Button>
      </form>
    </div>
  );
};

const parseDate = (value: string | null): Date | null => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
};

const Message = ({ title, text }: { title: string; text: string }) => (
  <div className="min-h-screen flex flex-col items-center justify-center gap-2 px-6 text-center bg-background">
    <CalendarDays size={32} className="text-muted-foreground/30" />
    <p className="text-sm font-semibold">{title}</p>
    <p className="text-xs text-muted-foreground">{text}</p>
  </div>
);

const CalendarPublicView = () => {
  const { token, code } = useParams();
  const link: LinkKey = token ? { token } : { code: code ?? "" };
  // Para guardar la sesión del dispositivo y la caché: el link largo conserva su clave de siempre.
  const linkKey = token ?? `c:${(code ?? "").toLowerCase()}`;
  const [params] = useSearchParams();
  // ?cita=…&fecha=… llega desde el aviso push: abre esa cita en su día.
  const linkedDate = parseDate(params.get("fecha"));

  const [view, setView] = useState<ViewMode>(linkedDate ? "day" : "week");
  const [current, setCurrent] = useState(() => linkedDate ?? new Date());
  const [selected, setSelected] = useState<string | null>(() => params.get("cita"));
  const [session, setSession] = useState<string | null>(() => readSession(linkKey));

  // La URL lleva la clave de acceso: que ningún buscador la indexe.
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  // Se pide el mes visible con una semana de margen a cada lado (cubre las semanas que cruzan de mes).
  const from = dateKey(new Date(current.getFullYear(), current.getMonth(), -6));
  const to = dateKey(new Date(current.getFullYear(), current.getMonth() + 1, 7));

  const { data, error, isLoading, isFetching } = useQuery({
    queryKey: ["calendar_public_view", linkKey, from, to, session],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("calendar-public-view", { body: { ...link, from, to, session } });
      if (error) {
        if (statusOf(error) === 404) throw new InvalidLink();
        if (statusOf(error) === 401) {
          const body = await (error as { context: Response }).context.json().catch(() => null);
          throw new PasswordRequired(body?.calendar ?? null);
        }
        throw error;
      }
      return data as PublicData;
    },
    placeholderData: keepPreviousData,
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: true,
    retry: (count, err) => !(err instanceof InvalidLink) && !(err instanceof PasswordRequired) && count < 2,
  });

  const calendar = data?.calendar;
  const interval = calendar?.duration_min || 30;

  useEffect(() => {
    if (calendar) document.title = `${calendar.businessName || calendar.name || "Calendario"} · Citas`;
  }, [calendar]);

  const appointments = useMemo(() => (data?.appointments ?? []).map((a) => ({
    ...a,
    time: `${String(a.hour).padStart(2, "0")}:${String(a.minute).padStart(2, "0")}`,
    rawStatus: "confirmed",
    notes: "",
    source: null,
  })), [data]);

  const blocked: BlockedSlot[] = useMemo(() => (data?.blockedSlots ?? []).map((b) => ({
    id: b.id,
    type: b.type,
    reason: "",
    date: b.date ?? undefined,
    startHour: b.start_hour ?? undefined,
    startMinute: b.start_minute ?? undefined,
    endHour: b.end_hour ?? undefined,
    endMinute: b.end_minute ?? undefined,
    startDate: b.range_start ?? undefined,
    endDate: b.range_end ?? undefined,
  })), [data]);

  if (error instanceof InvalidLink) {
    return <Message title="Este link no está disponible" text="Puede que se haya desactivado o cambiado. Pide el link actualizado." />;
  }
  if (error instanceof PasswordRequired) {
    return <PasswordGate link={link} brand={error.brand} onUnlocked={(value) => { saveSession(linkKey, value); setSession(value); }} />;
  }
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 size={24} className="animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (!data || !calendar) {
    return <Message title="No se pudo cargar el calendario" text="Revisa tu conexión y vuelve a abrir el link." />;
  }

  const detail = appointments.find((a) => a.id === selected) ?? null;
  const select = (id: string) => setSelected(id || null);
  const noop = () => {};

  const move = (dir: 1 | -1) => {
    const d = new Date(current);
    if (view === "day") d.setDate(d.getDate() + dir);
    if (view === "week") d.setDate(d.getDate() + dir * 7);
    if (view === "month") d.setMonth(d.getMonth() + dir, 1);
    setCurrent(d);
    setSelected(null);
  };

  const monday = startOfWeek(current);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const today = new Date();
  const showingToday = view === "day" ? sameDay(current, today)
    : view === "week" ? sameDay(startOfWeek(today), monday)
    : current.getMonth() === today.getMonth() && current.getFullYear() === today.getFullYear();
  const headerLabel = view === "day"
    ? `${DAYS_ES[current.getDay()]} ${current.getDate()} de ${MONTHS_ES[current.getMonth()]} ${current.getFullYear()}`
    : view === "week"
      ? monday.getMonth() === sunday.getMonth()
        ? `${monday.getDate()} – ${sunday.getDate()} ${MONTHS_ES[monday.getMonth()]} ${monday.getFullYear()}`
        : `${monday.getDate()} ${MONTHS_ES[monday.getMonth()]} – ${sunday.getDate()} ${MONTHS_ES[sunday.getMonth()]} ${sunday.getFullYear()}`
      : `${MONTHS_ES[current.getMonth()]} ${current.getFullYear()}`;

  const gridProps = {
    current, onSelect: select, selected, onSlotClick: noop, onBlockClick: noop, blocked, appointments,
    availability: calendar.availability, interval, readOnly: true,
  };
  const grid = view === "day" ? <DayView {...gridProps} />
    : view === "week" ? <WeekView {...gridProps} />
    : <MonthView current={current} onSelect={select} selected={selected} onBlockClick={noop} selectedBlockId={null} blocked={blocked} appointments={appointments} />;

  const detailCard = detail && (
    <div className="space-y-4">
      <div className="pr-10">
        <p className="font-semibold text-sm break-words">{detail.name}</p>
        <p className="text-xs text-muted-foreground mt-0.5">
          {detail.date} · {detail.time}{detail.duration_min ? ` · ${detail.duration_min} min` : ""}
        </p>
      </div>
      <AppointmentDataText
        key={detail.id}
        text={detail.answers.length
          ? buildAppointmentText({ answers: detail.answers, date: detail.date, hour: detail.hour, minute: detail.minute, lang: calendar.language })
          : ""}
      />
    </div>
  );

  const upcoming = appointments
    .filter((a) => a.date >= dateKey(today))
    .sort((a, b) => a.date.localeCompare(b.date) || a.hour - b.hour || a.minute - b.minute)
    .slice(0, 4);

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4">
        <header className="flex items-center gap-3">
          <Logo url={calendar.logoUrl} />
          <div className="min-w-0 flex-1">
            <h1 className="text-base font-semibold truncate">{calendar.businessName || calendar.name || "Calendario"}</h1>
            <p className="text-xs text-muted-foreground truncate">
              Solo lectura{calendar.timezone ? ` · Horarios de ${calendar.timezone.replace(/_/g, " ")}` : ""}
            </p>
          </div>
          {isFetching && <Loader2 size={14} className="animate-spin text-muted-foreground shrink-0" />}
        </header>

        <div className="inline-flex items-center gap-0.5 bg-secondary/60 rounded-xl p-1">
          {(["day", "week", "month"] as ViewMode[]).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                view === v ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {v === "day" ? "Día" : v === "week" ? "Semana" : "Mes"}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 border-b border-border/40 pb-3">
          <button onClick={() => move(-1)} aria-label="Anterior" className="w-8 h-8 flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-secondary shrink-0">
            <ChevronLeft size={17} />
          </button>
          <div className="flex-1 flex items-center justify-center gap-2 min-w-0">
            <h2 className="text-base font-bold capitalize truncate">{headerLabel}</h2>
            {!showingToday && (
              <button onClick={() => setCurrent(new Date())} className="shrink-0 text-[11px] font-semibold text-primary bg-primary/10 hover:bg-primary/20 px-2.5 py-0.5 rounded-full">
                Hoy
              </button>
            )}
          </div>
          <button onClick={() => move(1)} aria-label="Siguiente" className="w-8 h-8 flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-secondary shrink-0">
            <ChevronRight size={17} />
          </button>
        </div>

        <div className={view !== "month" ? "grid lg:grid-cols-[1fr_300px] gap-6" : "space-y-4"}>
          <div className="min-w-0 overflow-hidden">
            {view === "day" && (
              <div className="lg:hidden">
                <MobileMonthStrip current={current} setCurrent={setCurrent} appointments={appointments} />
              </div>
            )}
            {grid}
          </div>

          <aside className={`hidden lg:block bg-card border rounded-2xl p-5 h-fit relative ${view === "month" && !detail ? "lg:hidden" : ""}`}>
            {detail ? (
              <>
                <button onClick={() => setSelected(null)} aria-label="Cerrar" className="absolute top-3 right-3 w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary">
                  <X size={14} />
                </button>
                {detailCard}
              </>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground text-center py-4">Selecciona una cita para ver sus datos</p>
                {upcoming.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Próximas citas</p>
                    {upcoming.map((a) => (
                      <button
                        key={a.id}
                        onClick={() => { const d = parseDate(a.date); if (d) setCurrent(d); setSelected(a.id); }}
                        className="w-full text-left px-3 py-2 rounded-xl bg-secondary/40 hover:bg-secondary/70"
                      >
                        <p className="text-xs font-medium truncate">{a.name}</p>
                        <p className="text-[10px] text-muted-foreground">{a.date} · {a.time}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      </div>

      {detail && (
        <div className="lg:hidden">
          <div className="fixed inset-0 bg-black/50 z-40" onClick={() => setSelected(null)} />
          <div className="fixed bottom-0 inset-x-0 z-50 bg-card rounded-t-3xl shadow-2xl max-h-[85dvh] overflow-y-auto px-5 pt-5 pb-8">
            <button onClick={() => setSelected(null)} aria-label="Cerrar" className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full bg-secondary/70 text-muted-foreground">
              <X size={15} />
            </button>
            {detailCard}
          </div>
        </div>
      )}
    </div>
  );
};

export default CalendarPublicView;
