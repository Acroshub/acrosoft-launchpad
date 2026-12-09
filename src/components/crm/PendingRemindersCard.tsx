// Tarjeta del Inicio (solo superadmin): tareas de una columna elegida y recordatorios por enviar.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";
import { Bell, ChevronRight, ListTodo, User } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { supabase, type CrmPushReminder, type CrmTask } from "@/lib/supabase";
import { useContacts, usePushReminders, useTaskBoards, useTasks } from "@/hooks/useCrmData";
import { OPEN_BOARD_KEY } from "@/lib/taskOrder";

/** Tablero y columna elegidos (por dispositivo) */
const PREF_KEY = "crm_home_pending";
const LIMIT = 6;

const PRIORITY: Record<string, { label: string; dot: string }> = {
  high:   { label: "Alta",  dot: "bg-destructive" },
  medium: { label: "Media", dot: "bg-amber-500" },
  low:    { label: "Baja",  dot: "bg-muted-foreground/40" },
};

const readPref = (): { boardId?: string; column?: string } => {
  try { return JSON.parse(localStorage.getItem(PREF_KEY) ?? "{}"); } catch { return {}; }
};

const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString("es", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** El título se guarda como "🔔 <nombre>"; en la tarjeta va sin la campana. */
const cleanTitle = (t: string) => t.replace(/^🔔\s*/u, "");

const SectionTitle = ({ icon: Icon, label, count }: { icon: React.ElementType; label: string; count: number }) => (
  <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/60">
    <Icon size={11} /> {label}
    {count > 0 && <span className="ml-0.5 tabular-nums font-semibold">{count}</span>}
  </p>
);

const MoreButton = ({ hidden, open, onClick }: { hidden: number; open: boolean; onClick: () => void }) =>
  hidden > 0 || open ? (
    <button type="button" onClick={onClick} className="w-full py-2 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors">
      {open ? "Ver menos" : `Ver ${hidden} más`}
    </button>
  ) : null;

const PendingRemindersCard = ({ className, onOpenTasks, onOpenContact }: {
  className?: string;
  onOpenTasks: () => void;
  onOpenContact: (contactId: string) => void;
}) => {
  const { data: boards = [] } = useTaskBoards();
  const { data: contacts = [] } = useContacts();
  const { data: reminders = [] } = usePushReminders();

  const [pref, setPrefState] = useState(readPref);
  const setPref = (next: { boardId?: string; column?: string }) => {
    setPrefState(next);
    localStorage.setItem(PREF_KEY, JSON.stringify(next));
  };

  const board = boards.find((b) => b.id === pref.boardId) ?? boards[0] ?? null;
  const column = board && pref.column && board.columns.includes(pref.column) ? pref.column : board?.columns[0] ?? null;
  const { data: boardTasks = [] } = useTasks(board?.id ?? null);
  const columnTasks = useMemo(
    () => boardTasks.filter((t) => t.stage === column).sort((a, b) => a.position - b.position),
    [boardTasks, column],
  );

  const pending = useMemo(
    () => reminders.filter((r) => r.status === "pending").sort((a, b) => a.remind_at.localeCompare(b.remind_at)),
    [reminders],
  );

  // Tareas de los recordatorios (pueden estar en cualquier tablero)
  const reminderTaskIds = useMemo(
    () => [...new Set(pending.map((r) => r.task_id).filter((id): id is string => !!id))].sort(),
    [pending],
  );
  const { data: reminderTasks = [] } = useQuery({
    queryKey: ["crm_tasks_by_ids", reminderTaskIds],
    queryFn: async () => {
      const { data, error } = await supabase.from("crm_tasks").select("id, title, board_id, stage").in("id", reminderTaskIds);
      if (error) throw error;
      return data as Pick<CrmTask, "id" | "title" | "board_id" | "stage">[];
    },
    enabled: reminderTaskIds.length > 0,
  });

  const contactName = (id: string | null) => (id ? contacts.find((c) => c.id === id)?.name ?? null : null);

  const [allTasks, setAllTasks] = useState(false);
  const [allReminders, setAllReminders] = useState(false);
  const shownTasks = allTasks ? columnTasks : columnTasks.slice(0, LIMIT);
  const shownReminders = allReminders ? pending : pending.slice(0, LIMIT);

  const openBoard = (boardId: string | undefined) => {
    if (boardId) sessionStorage.setItem(OPEN_BOARD_KEY, boardId);
    onOpenTasks();
  };

  const openReminder = (r: CrmPushReminder) => {
    if (r.contact_id) onOpenContact(r.contact_id);
    else openBoard(reminderTasks.find((t) => t.id === r.task_id)?.board_id);
  };

  const now = Date.now();

  return (
    <div className={cn("bg-card border rounded-2xl overflow-hidden", className)}>
      <div className="px-5 py-4 border-b flex items-center justify-between">
        <h2 className="text-sm font-semibold">Pendientes y Recordatorios</h2>
        {(columnTasks.length + pending.length) > 0 && (
          <span className="text-xs font-bold bg-primary/10 text-primary px-2 py-0.5 rounded-full">
            {columnTasks.length + pending.length}
          </span>
        )}
      </div>

      {/* ── Tareas de la columna elegida ── */}
      <div className="px-5 pt-4 pb-2 space-y-2.5">
        <SectionTitle icon={ListTodo} label="Tareas" count={columnTasks.length} />
        {boards.length === 0 ? (
          <button type="button" onClick={onOpenTasks} className="text-xs text-muted-foreground hover:text-foreground">
            Todavía no hay tableros. Crea uno en Tareas →
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Select value={board?.id} onValueChange={(id) => setPref({ boardId: id })}>
              <SelectTrigger className="h-9" aria-label="Tablero"><SelectValue placeholder="Tablero" /></SelectTrigger>
              <SelectContent>
                {boards.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={column ?? undefined} onValueChange={(c) => setPref({ boardId: board?.id, column: c })}>
              <SelectTrigger className="h-9" aria-label="Columna"><SelectValue placeholder="Columna" /></SelectTrigger>
              <SelectContent>
                {(board?.columns ?? []).map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
      {board && (
        columnTasks.length === 0 ? (
          <p className="px-5 pb-4 text-xs text-muted-foreground/60">No hay tareas en «{column}».</p>
        ) : (
          <div className="divide-y">
            {shownTasks.map((t) => {
              const p = t.priority ? PRIORITY[t.priority] : null;
              const contact = contactName(t.contact_id);
              return (
                <button key={t.id} type="button" onClick={() => openBoard(board.id)}
                  className="w-full px-5 py-3 flex items-center gap-3 text-left hover:bg-secondary/40 transition-colors">
                  <span className={cn("w-2 h-2 rounded-full shrink-0", p?.dot ?? "bg-transparent border border-border")} title={p ? `Prioridad ${p.label.toLowerCase()}` : "Sin prioridad"} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{t.title}</p>
                    {(contact || t.description) && (
                      <p className="text-xs text-muted-foreground truncate">
                        {contact ? `${contact}${t.description ? " · " : ""}` : ""}{t.description ?? ""}
                      </p>
                    )}
                  </div>
                  <ChevronRight size={14} className="text-muted-foreground/40 shrink-0" />
                </button>
              );
            })}
            <MoreButton hidden={columnTasks.length - shownTasks.length} open={allTasks} onClick={() => setAllTasks((v) => !v)} />
          </div>
        )
      )}

      {/* ── Recordatorios que aún no se envían ── */}
      <div className="px-5 pt-4 pb-1.5 border-t">
        <SectionTitle icon={Bell} label="Recordatorios por enviar" count={pending.length} />
      </div>
      {pending.length === 0 ? (
        <p className="px-5 pb-4 text-xs text-muted-foreground/60">No hay recordatorios programados.</p>
      ) : (
        <div className="divide-y pb-1">
          {shownReminders.map((r) => {
            const task = r.task_id ? reminderTasks.find((t) => t.id === r.task_id) : null;
            const contact = contactName(r.contact_id);
            const late = new Date(r.remind_at).getTime() < now;
            const origin = r.contact_id
              ? { icon: User, text: contact ?? cleanTitle(r.title) }
              : { icon: ListTodo, text: task?.title ?? cleanTitle(r.title) };
            const OriginIcon = origin.icon;
            return (
              <button key={r.id} type="button" onClick={() => openReminder(r)}
                className="w-full px-5 py-3 flex items-start gap-3 text-left hover:bg-secondary/40 transition-colors">
                <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <Bell size={15} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold capitalize">
                    {formatWhen(r.remind_at)}
                    <span className={cn("ml-1.5 normal-case font-normal", late ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
                      {late ? "· enviándose" : `· ${formatDistanceToNow(new Date(r.remind_at), { addSuffix: true, locale: es })}`}
                    </span>
                  </p>
                  <p className="text-sm font-medium truncate mt-0.5 flex items-center gap-1.5">
                    <OriginIcon size={12} className="text-muted-foreground shrink-0" />
                    <span className="truncate">{origin.text}</span>
                  </p>
                  {r.message && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2 break-words">{r.message}</p>}
                </div>
              </button>
            );
          })}
          <MoreButton hidden={pending.length - shownReminders.length} open={allReminders} onClick={() => setAllReminders((v) => !v)} />
        </div>
      )}
    </div>
  );
};

export default PendingRemindersCard;
