import { useState, useMemo, useRef, useEffect, useSyncExternalStore } from "react";
import {
  DndContext, DragOverlay, MouseSensor, TouchSensor, KeyboardSensor, MeasuringStrategy,
  useSensor, useSensors, pointerWithin, rectIntersection, closestCenter, getFirstCollision,
  defaultDropAnimationSideEffects,
  type CollisionDetection, type DragStartEvent, type DragOverEvent, type DragEndEvent, type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  SortableContext, useSortable, arrayMove, sortableKeyboardCoordinates,
  verticalListSortingStrategy, horizontalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import {
  Plus, X, GripVertical, Check, ChevronDown, Loader2, Bell, BellRing,
  User, ListTodo, Kanban,
  AlertCircle, AlertTriangle, Minus, Pencil, Trash2,
} from "lucide-react";
import {
  useTaskBoards, useCreateTaskBoard, useUpdateTaskBoard, useDeleteTaskBoard,
  useTasks, useCreateTask, useUpdateTask, useDeleteTask,
  useContacts, useBatchUpdateTaskStage, useMoveTasks,
} from "@/hooks/useCrmData";
import { planTaskMoves } from "@/lib/taskOrder";
import PushReminders, { usePendingReminderCount } from "@/components/crm/PushReminders";
import type { CrmTaskBoard, CrmContact, CrmTask } from "@/lib/supabase";
import { toast } from "sonner";
import { OPEN_BOARD_KEY } from "@/lib/taskOrder";
import DeleteConfirmDialog from "@/components/shared/DeleteConfirmDialog";

const DEFAULT_COLUMNS = ["Por hacer", "En progreso", "Completado"];

const PRIORITY_STYLES: Record<string, { label: string; className: string; icon: React.ElementType }> = {
  low:    { label: "Baja",  className: "bg-muted text-muted-foreground border-border",                    icon: Minus },
  medium: { label: "Media", className: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-800/40", icon: AlertTriangle },
  high:   { label: "Alta",  className: "bg-destructive/10 text-destructive border-destructive/20",         icon: AlertCircle },
};

// ─── Utilidades del tablero ───────────────────────────────────
// Cada columna se identifica como "col:<nombre>" para no confundirla con el id de una tarea (uuid).
const colId   = (name: string) => `col:${name}`;
const isColId = (id: UniqueIdentifier) => typeof id === "string" && id.startsWith("col:");
const colName = (id: UniqueIdentifier) => String(id).slice(4);

/** Ids de las tarjetas de cada columna, en orden. */
type ColumnMap = Record<string, string[]>;

const hasKey = (map: ColumnMap, id: UniqueIdentifier) => Object.prototype.hasOwnProperty.call(map, id);
const findContainer = (id: UniqueIdentifier, map: ColumnMap): string | undefined =>
  hasKey(map, id) ? String(id) : Object.keys(map).find((k) => map[k].includes(String(id)));

const DESKTOP_QUERY = "(min-width: 1024px)";
const subscribeDesktop = (cb: () => void) => {
  const mql = window.matchMedia(DESKTOP_QUERY);
  mql.addEventListener("change", cb);
  return () => mql.removeEventListener("change", cb);
};
/** Solo se dibuja un diseño (escritorio o celular): dos a la vez repetirían los ids de arrastre. */
const useIsDesktop = () =>
  useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP_QUERY).matches, () => true);

const DROP_ANIMATION = {
  duration: 180,
  easing: "cubic-bezier(0.2, 0, 0, 1)",
  sideEffects: defaultDropAnimationSideEffects({ styles: { active: { opacity: "0" } } }),
};

const ANNOUNCEMENTS = {
  onDragStart: () => "Tarjeta levantada",
  onDragOver: () => undefined,
  onDragEnd: () => "Tarjeta soltada",
  onDragCancel: () => "Movimiento cancelado",
};

// ─── Vista de una tarjeta (sin lógica de arrastre) ────────────
const TaskView = ({
  task, contact, canEdit, onEdit, onDelete, draggable, columns, currentCol, onMoveToCol, onReminders, reminderCount = 0,
}: {
  task: CrmTask; contact?: CrmContact | null;
  canEdit?: boolean; onEdit?: () => void; onDelete?: () => void; draggable?: boolean;
  onReminders?: () => void; reminderCount?: number;
  columns?: string[]; currentCol?: string; onMoveToCol?: (col: string) => void;
}) => {
  const priority = task.priority ? PRIORITY_STYLES[task.priority] : null;
  const PriorityIcon = priority?.icon;

  const priorityBorderClass = task.priority === "high"
    ? "border-l-[3px] border-l-destructive"
    : task.priority === "medium"
    ? "border-l-[3px] border-l-amber-400"
    : task.priority === "low"
    ? "border-l-[3px] border-l-muted-foreground/30"
    : "";

  return (
    <div className={`bg-card border rounded-2xl overflow-hidden ${priorityBorderClass}`}>
      <div className="flex items-start gap-2.5 px-3.5 py-3">
        {draggable && <GripVertical size={13} className="text-muted-foreground/25 mt-0.5 shrink-0" />}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold leading-tight">{task.title}</p>
          {task.description && (
            <p className="text-xs text-muted-foreground mt-1 line-clamp-2 leading-relaxed">{task.description}</p>
          )}
          {(priority || contact) && (
            <div className="flex items-center gap-1.5 mt-2 flex-wrap">
              {priority && PriorityIcon && (
                <span className={`inline-flex items-center gap-1 text-[10px] font-semibold border rounded-full px-2 py-0.5 ${priority.className}`}>
                  <PriorityIcon size={9} /> {priority.label}
                </span>
              )}
              {contact && (
                <span className="inline-flex items-center gap-1 text-[10px] font-medium border rounded-full px-2 py-0.5 bg-secondary text-muted-foreground">
                  <User size={9} /> {contact.name}
                </span>
              )}
            </div>
          )}
        </div>
        <div className="flex items-center shrink-0">
          {onReminders && (
            <button onClick={onReminders} aria-label="Recordatorios" title={reminderCount > 0 ? `${reminderCount} recordatorio(s) programado(s)` : "Programar recordatorio"}
              className={`relative w-8 h-8 flex items-center justify-center rounded-xl transition-colors hover:bg-secondary ${reminderCount > 0 ? "text-primary" : "text-muted-foreground"}`}>
              {reminderCount > 0 ? <BellRing size={13} /> : <Bell size={13} />}
              {reminderCount > 1 && (
                <span className="absolute top-0.5 right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-primary text-primary-foreground text-[9px] font-bold flex items-center justify-center">{reminderCount}</span>
              )}
            </button>
          )}
          {canEdit && onEdit && (
            <button onClick={onEdit} aria-label="Editar tarea" className="w-8 h-8 flex items-center justify-center rounded-xl text-muted-foreground hover:bg-secondary transition-colors">
              <Pencil size={13} />
            </button>
          )}
          {onDelete && (
            <button onClick={onDelete} aria-label="Eliminar tarea" className="w-8 h-8 flex items-center justify-center rounded-xl text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors">
              <X size={14} />
            </button>
          )}
        </div>
      </div>
      {/* Celular: mover a otra columna */}
      {onMoveToCol && columns && columns.length > 1 && (
        <div className="lg:hidden flex items-center gap-2 px-3.5 pb-3 flex-wrap">
          <span className="text-[10px] text-muted-foreground/60 shrink-0">Mover:</span>
          {columns.filter((c) => c !== currentCol).map((col) => (
            <button
              key={col}
              onClick={(e) => { e.stopPropagation(); onMoveToCol(col); }}
              className="text-[10px] font-semibold px-2.5 py-1 rounded-full bg-secondary hover:bg-primary hover:text-primary-foreground transition-all active:scale-95"
            >
              {col}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

// ─── Tarjeta arrastrable, con edición en línea ────────────────
const TaskCard = ({
  task, contact, allContacts, onDelete, columns, currentCol, onMoveToCol, canEdit, onReminders,
}: {
  task: CrmTask; contact?: CrmContact | null; allContacts: CrmContact[];
  onDelete?: () => void; onReminders?: () => void;
  columns?: string[]; currentCol?: string; onMoveToCol?: (col: string) => void; canEdit?: boolean;
}) => {
  const updateTask = useUpdateTask();
  const reminderCount = usePendingReminderCount({ taskId: task.id });
  const [isEditing,   setIsEditing]   = useState(false);
  const [editTitle,   setEditTitle]   = useState(task.title);
  const [editDesc,    setEditDesc]    = useState(task.description ?? "");
  const [editPri,     setEditPri]     = useState<CrmTask["priority"]>(task.priority);
  const [editContact, setEditContact] = useState(task.contact_id ?? "");

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id, data: { type: "task" }, disabled: !canEdit || isEditing,
  });
  const style = { transform: CSS.Translate.toString(transform), transition };

  const openEdit = () => {
    setEditTitle(task.title);
    setEditDesc(task.description ?? "");
    setEditPri(task.priority);
    setEditContact(task.contact_id ?? "");
    setIsEditing(true);
  };

  // Se cierra al instante: el cambio ya se ve y se guarda detrás
  const handleSaveEdit = () => {
    if (!editTitle.trim()) return;
    setIsEditing(false);
    updateTask
      .mutateAsync({ id: task.id, title: editTitle.trim(), description: editDesc.trim() || null, priority: editPri, contact_id: editContact || null })
      .catch(() => toast.error("Error al guardar los cambios"));
  };

  if (isEditing) {
    return (
      <div
        ref={setNodeRef} style={style}
        className="bg-card border rounded-2xl p-3.5 space-y-2.5 shadow-sm animate-in fade-in zoom-in-95"
        onKeyDown={(e) => { if (e.key === "Escape") setIsEditing(false); }}
      >
        <Input autoFocus value={editTitle} onChange={(e) => setEditTitle(e.target.value)} placeholder="Título *" className="h-8 text-sm" />
        <Textarea value={editDesc} onChange={(e) => setEditDesc(e.target.value)} placeholder="Descripción (opcional)" rows={2} className="text-xs resize-none min-h-0" />
        <div className="flex gap-1.5">
          {(["", "low", "medium", "high"] as const).map((p) => {
            const pStyle = p ? PRIORITY_STYLES[p] : null;
            const active = editPri === (p || null);
            return (
              <button key={p} type="button" onClick={() => setEditPri(p || null)}
                className={`flex-1 text-[10px] font-semibold rounded-xl border py-2 transition-all ${active ? (p ? pStyle!.className : "bg-secondary text-foreground border-border") : "text-muted-foreground border-transparent hover:bg-secondary/50"}`}
              >
                {p ? pStyle!.label : "—"}
              </button>
            );
          })}
        </div>
        {allContacts.length > 0 && (
          <div className="relative">
            <select value={editContact} onChange={(e) => setEditContact(e.target.value)}
              className="w-full h-9 rounded-xl border bg-background text-xs pl-3 pr-7 appearance-none focus:outline-none focus:ring-1 focus:ring-primary text-muted-foreground">
              <option value="">Sin contacto</option>
              {allContacts.map((c) => <option key={c.id} value={c.id}>{c.name}{c.email ? ` — ${c.email}` : ""}</option>)}
            </select>
            <ChevronDown size={11} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          </div>
        )}
        <div className="flex gap-2 pt-0.5">
          <Button size="sm" className="flex-1 h-9 rounded-xl" disabled={!editTitle.trim()} onClick={handleSaveEdit}>
            Guardar
          </Button>
          <button onClick={() => setIsEditing(false)} className="h-9 px-3 rounded-xl border text-muted-foreground hover:bg-secondary transition-colors"><X size={13} /></button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={setNodeRef} style={style} {...attributes} {...listeners}
      className={`select-none outline-none rounded-2xl focus-visible:ring-2 focus-visible:ring-primary/50 ${
        canEdit ? "cursor-grab active:cursor-grabbing" : ""
      } ${isDragging ? "opacity-30" : "hover:shadow-sm"}`}
    >
      <TaskView
        task={task} contact={contact} canEdit={canEdit} draggable={canEdit}
        onEdit={openEdit} onDelete={onDelete}
        onReminders={onReminders} reminderCount={reminderCount}
        columns={columns} currentCol={currentCol} onMoveToCol={onMoveToCol}
      />
    </div>
  );
};

// ─── Columna (escritorio): arrastrable por su asa ─────────────
const KanbanColumn = ({
  name, count, active, canReorder, onRename, onDelete, ids, children, footer,
}: {
  name: string; count: number; active: boolean; canReorder: boolean;
  onRename?: (newName: string) => void; onDelete?: () => void;
  ids: string[]; children: React.ReactNode; footer: React.ReactNode;
}) => {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(name);
  const commit = () => { if (val.trim() && val.trim() !== name) onRename?.(val.trim()); setEditing(false); };

  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: colId(name), data: { type: "column" }, disabled: !canReorder,
  });
  const style = { transform: CSS.Translate.toString(transform), transition };

  return (
    <div
      ref={setNodeRef} style={style}
      className={`flex flex-col w-72 shrink-0 rounded-2xl border bg-secondary/30 overflow-hidden transition-shadow duration-150 ${
        active ? "ring-2 ring-primary/40" : ""
      } ${isDragging ? "opacity-40" : ""}`}
    >
      <div className="px-4 py-3.5 flex items-center gap-2 bg-card border-b">
        {canReorder && (
          <button
            ref={setActivatorNodeRef} {...attributes} {...listeners}
            aria-label="Mover columna"
            className="cursor-grab active:cursor-grabbing p-0.5 rounded text-muted-foreground/25 hover:text-muted-foreground/60 transition-colors shrink-0 touch-none"
          >
            <GripVertical size={14} />
          </button>
        )}
        {editing ? (
          <div className="flex items-center gap-2 flex-1">
            <Input value={val} onChange={(e) => setVal(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") { setVal(name); setEditing(false); } }}
              className="h-7 text-xs flex-1" autoFocus />
            <button onClick={commit} className="p-1 rounded-lg hover:bg-secondary text-primary transition-colors"><Check size={13} /></button>
          </div>
        ) : (
          <>
            {onRename ? (
              <button onClick={() => { setVal(name); setEditing(true); }} className="text-sm font-semibold flex-1 truncate text-left hover:text-primary transition-colors" title="Renombrar columna">
                {name}
              </button>
            ) : (
              <span className="text-sm font-semibold flex-1 truncate">{name}</span>
            )}
            <span className="text-[11px] font-semibold text-muted-foreground bg-secondary w-6 h-6 rounded-full flex items-center justify-center shrink-0">{count}</span>
            {onDelete && (
              <button onClick={onDelete} aria-label="Eliminar columna" className="w-6 h-6 flex items-center justify-center rounded-lg text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 transition-colors shrink-0">
                <X size={12} />
              </button>
            )}
          </>
        )}
      </div>
      <div className="flex-1 p-3 space-y-2.5 min-h-[120px]">
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          {children}
        </SortableContext>
        {footer}
      </div>
    </div>
  );
};

// ─── Tablero ──────────────────────────────────────────────────
const TasksBoard = ({
  board, allContacts, onUpdateBoard, canCreate, canEdit, canDelete,
}: {
  board: CrmTaskBoard; allContacts: CrmContact[];
  onUpdateBoard: (patch: Partial<CrmTaskBoard>) => Promise<void>;
  canCreate: boolean; canEdit: boolean; canDelete: boolean;
}) => {
  const { data: tasks = [] } = useTasks(board.id);
  const createTask            = useCreateTask();
  const deleteTask            = useDeleteTask();
  const batchUpdateTasks      = useBatchUpdateTaskStage();
  const moveTasks             = useMoveTasks();
  const isDesktop             = useIsDesktop();

  const columns = board.columns;

  const taskById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  // Orden de cada columna según lo guardado (solo cuenta la posición)
  const baseMap = useMemo<ColumnMap>(() => {
    const map: ColumnMap = {};
    columns.forEach((c) => { map[colId(c)] = []; });
    [...tasks]
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      .forEach((t) => { map[colId(t.stage)]?.push(t.id); });
    return map;
  }, [tasks, columns]);

  // Mientras se arrastra (y un instante después de soltar) manda este orden local
  const [dragItems, setDragItems] = useState<ColumnMap | null>(null);
  const [activeId, setActiveId]   = useState<UniqueIdentifier | null>(null);
  const view = dragItems ?? baseMap;

  const settling    = useRef(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout>>();
  const lastOverId  = useRef<UniqueIdentifier | null>(null);
  const endDrag = () => {
    settling.current = false;
    clearTimeout(settleTimer.current);
    setActiveId(null);
    setDragItems(null);
    lastOverId.current = null;
  };
  // Al soltar se escribe el cambio en memoria; en cuanto las tareas se actualizan se suelta el orden local
  useEffect(() => { if (settling.current) endDrag(); }, [tasks]);
  useEffect(() => () => clearTimeout(settleTimer.current), []);

  const [addingTo, setAddingTo]         = useState<string | null>(null);
  const [newTitle, setNewTitle]         = useState("");
  const [newDesc, setNewDesc]           = useState("");
  const [newPri, setNewPri]             = useState<"low" | "medium" | "high" | "">("");
  const [newContactId, setNewContactId] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleteColTarget, setDeleteColTarget] = useState<string | null>(null);
  // El diálogo de recordatorios va fuera de las tarjetas: dentro, sus eventos llegarían al arrastre
  const [remindersTask, setRemindersTask] = useState<CrmTask | null>(null);
  const [addingCol, setAddingCol]       = useState(false);
  const [newColName, setNewColName]     = useState("");
  const [mobileCol, setMobileCol]       = useState(columns[0] ?? "");
  const activeMobileCol = columns.includes(mobileCol) ? mobileCol : (columns[0] ?? "");

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const activeType = activeId == null ? null : isColId(activeId) ? "column" : "task";

  const collisionDetection: CollisionDetection = (args) => {
    if (activeType === "column") {
      return closestCenter({
        ...args,
        droppableContainers: args.droppableContainers.filter((c) => isColId(c.id)),
      });
    }
    // Tarjetas: lo que está bajo el puntero; si no hay nada, lo más cercano por intersección
    const pointer = pointerWithin(args);
    const collisions = pointer.length > 0 ? pointer : rectIntersection(args);
    let overId = getFirstCollision(collisions, "id");
    if (overId != null) {
      // Sobre una columna: apuntar a la tarjeta más cercana de esa columna
      if (isColId(overId) && hasKey(view, overId) && view[String(overId)].length > 0) {
        const own = view[String(overId)];
        overId = closestCenter({
          ...args,
          droppableContainers: args.droppableContainers.filter((c) => c.id !== overId && own.includes(String(c.id))),
        })[0]?.id ?? overId;
      }
      lastOverId.current = overId;
      return [{ id: overId }];
    }
    return lastOverId.current != null ? [{ id: lastOverId.current }] : [];
  };

  const handleDragStart = ({ active }: DragStartEvent) => {
    settling.current = false;
    clearTimeout(settleTimer.current);
    setActiveId(active.id);
    if (!isColId(active.id)) setDragItems(baseMap);
  };

  // La tarjeta cambia de columna mientras se arrastra: así las demás se apartan en vivo
  const handleDragOver = ({ active, over }: DragOverEvent) => {
    if (!over || isColId(active.id)) return;
    setDragItems((prev) => {
      if (!prev) return prev;
      const from = findContainer(active.id, prev);
      const to   = findContainer(over.id, prev);
      if (!from || !to || from === to) return prev;
      const fromItems = prev[from];
      const toItems   = prev[to];
      let index: number;
      if (hasKey(prev, over.id)) {
        index = toItems.length;
      } else {
        const overIndex = toItems.indexOf(String(over.id));
        const translated = active.rect.current.translated;
        const below = !!translated && translated.top > over.rect.top + over.rect.height / 2;
        index = overIndex >= 0 ? overIndex + (below ? 1 : 0) : toItems.length;
      }
      return {
        ...prev,
        [from]: fromItems.filter((id) => id !== String(active.id)),
        [to]: [...toItems.slice(0, index), String(active.id), ...toItems.slice(index)],
      };
    });
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    // Columna: nuevo orden de columnas
    if (isColId(active.id)) {
      if (over && active.id !== over.id && isColId(over.id)) {
        const next = arrayMove(columns, columns.indexOf(colName(active.id)), columns.indexOf(colName(over.id)));
        onUpdateBoard({ columns: next }).catch(() => toast.error("Error al reordenar las columnas"));
      }
      endDrag();
      return;
    }

    // Tarjeta
    const map = dragItems;
    if (!map) { endDrag(); return; }
    let finalMap = map;
    if (over) {
      const from = findContainer(active.id, map);
      const to   = findContainer(over.id, map);
      if (from && to && from === to) {
        const a = map[from].indexOf(String(active.id));
        const o = map[to].indexOf(String(over.id));
        if (o >= 0 && a !== o) finalMap = { ...map, [from]: arrayMove(map[from], a, o) };
      }
    }

    const dest = findContainer(active.id, finalMap);
    const moves = dest ? planTaskMoves(colName(dest), finalMap[dest], String(active.id), taskById) : [];

    if (moves.length === 0) { endDrag(); return; }
    // moveTasks escribe en memoria al momento; el orden local se suelta cuando las tareas ya lo reflejan
    setDragItems(finalMap);
    setActiveId(null);
    settling.current = true;
    settleTimer.current = setTimeout(endDrag, 600);
    moveTasks(board.id, moves).catch(() => toast.error("No se pudo guardar el movimiento"));
  };

  const handleRenameCol = (oldName: string, newName: string) => {
    if (columns.includes(newName)) { toast.error("Esa columna ya existe"); return; }
    Promise.all([
      onUpdateBoard({ columns: columns.map((c) => (c === oldName ? newName : c)) }),
      batchUpdateTasks.mutateAsync({ boardId: board.id, oldStage: oldName, newStage: newName }),
    ])
      .then(() => toast.success("Columna renombrada"))
      .catch(() => toast.error("Error al renombrar"));
  };
  const handleDeleteCol = (name: string) => {
    if ((view[colId(name)]?.length ?? 0) > 0) { toast.error(`"${name}" tiene tareas — muévelas antes.`); return; }
    setDeleteColTarget(name);
  };
  const handleConfirmDeleteCol = () => {
    if (!deleteColTarget) return;
    onUpdateBoard({ columns: columns.filter((c) => c !== deleteColTarget) })
      .then(() => toast.success("Columna eliminada"))
      .catch(() => toast.error("Error al eliminar"));
    setDeleteColTarget(null);
  };
  const handleAddCol = (name: string) => {
    if (columns.includes(name)) { toast.error("Esa columna ya existe"); return; }
    onUpdateBoard({ columns: [...columns, name] }).catch(() => toast.error("Error al añadir la columna"));
  };

  const handleSaveCard = (col: string) => {
    if (!newTitle.trim()) return;
    const ids = view[colId(col)] ?? [];
    const last = ids.length > 0 ? taskById.get(ids[ids.length - 1])?.position ?? 0 : -10;
    const task = {
      id: crypto.randomUUID(), created_at: new Date().toISOString(),
      board_id: board.id, title: newTitle.trim(), description: newDesc.trim() || null,
      priority: newPri || null, stage: col, contact_id: newContactId || null, position: last + 10,
    };
    setAddingTo(null);
    createTask.mutateAsync(task).catch(() => toast.error("Error al crear tarea"));
  };
  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const { id } = deleteTarget;
    setDeleteTarget(null);
    deleteTask.mutateAsync({ id, boardId: board.id })
      .then(() => toast.success("Tarea eliminada"))
      .catch(() => toast.error("Error al eliminar"));
  };

  // Celular: mover al final de otra columna
  const handleMoveMobile = (taskId: string, toCol: string) => {
    const ids = view[colId(toCol)] ?? [];
    const last = ids.length > 0 ? taskById.get(ids[ids.length - 1])?.position ?? 0 : -10;
    moveTasks(board.id, [{ id: taskId, stage: toCol, position: last + 10 }]).catch(() => toast.error("Error al mover tarea"));
  };

  const renderAddForm = (col: string) =>
    canCreate && addingTo === col ? (
      <div className="bg-card border rounded-2xl p-3.5 space-y-2.5 shadow-sm animate-in fade-in zoom-in-95">
        <Input autoFocus placeholder="Título *" value={newTitle} onChange={(e) => setNewTitle(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Escape") setAddingTo(null); if (e.key === "Enter" && newTitle.trim()) handleSaveCard(col); }} className="h-9 text-sm" />
        <Textarea placeholder="Descripción (opcional)" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} rows={2} className="text-xs resize-none min-h-0" />
        <div className="flex gap-1.5">
          {(["", "low", "medium", "high"] as const).map((p) => {
            const pStyle = p ? PRIORITY_STYLES[p] : null;
            return (
              <button key={p} onClick={() => setNewPri(p)}
                className={`flex-1 text-[10px] font-semibold rounded-xl border py-2 transition-all ${newPri === p ? (p ? pStyle!.className : "bg-secondary text-foreground border-border") : "text-muted-foreground border-transparent hover:bg-secondary/50"}`}>
                {p ? pStyle!.label : "—"}
              </button>
            );
          })}
        </div>
        {allContacts.length > 0 && (
          <div className="relative">
            <select value={newContactId} onChange={(e) => setNewContactId(e.target.value)}
              className="w-full h-9 rounded-xl border bg-background text-xs pl-3 pr-7 appearance-none focus:outline-none focus:ring-1 focus:ring-primary text-muted-foreground">
              <option value="">Contacto (opcional)</option>
              {allContacts.map((c) => <option key={c.id} value={c.id}>{c.name}{c.email ? ` — ${c.email}` : ""}</option>)}
            </select>
            <ChevronDown size={11} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          </div>
        )}
        <div className="flex gap-2">
          <Button size="sm" className="flex-1 h-9 rounded-xl" disabled={!newTitle.trim()} onClick={() => handleSaveCard(col)}>
            Guardar
          </Button>
          <button onClick={() => setAddingTo(null)} className="h-9 px-3 rounded-xl border text-muted-foreground hover:bg-secondary"><X size={13} /></button>
        </div>
      </div>
    ) : canCreate ? (
      <button
        onClick={() => { setAddingTo(col); setNewTitle(""); setNewDesc(""); setNewPri(""); setNewContactId(""); }}
        className="w-full flex items-center justify-center gap-1.5 h-10 rounded-xl text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/50 transition-colors border border-dashed border-border/60 hover:border-border mt-1"
      >
        <Plus size={13} /> Añadir tarea
      </button>
    ) : null;

  const renderCards = (col: string) =>
    (view[colId(col)] ?? []).map((id) => {
      const task = taskById.get(id);
      if (!task) return null;
      return (
        <TaskCard key={id} task={task}
          contact={task.contact_id ? (allContacts.find((c) => c.id === task.contact_id) ?? null) : null}
          allContacts={allContacts}
          canEdit={canEdit}
          onDelete={canDelete ? () => setDeleteTarget({ id: task.id, name: task.title }) : undefined}
          onReminders={() => setRemindersTask(task)}
          columns={columns} currentCol={col}
          onMoveToCol={canEdit ? (toCol) => handleMoveMobile(task.id, toCol) : undefined} />
      );
    });

  const activeColumnOfCard = activeType === "task" && activeId != null ? findContainer(activeId, view) : undefined;
  const activeTask = activeType === "task" && activeId != null ? taskById.get(String(activeId)) : undefined;

  const addColumnForm = (
    <div className="w-72 shrink-0 rounded-2xl border bg-card p-4 h-fit space-y-3">
      <Input placeholder="Nombre de la columna" value={newColName} onChange={(e) => setNewColName(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && newColName.trim()) { handleAddCol(newColName.trim()); setNewColName(""); setAddingCol(false); } if (e.key === "Escape") setAddingCol(false); }}
        className="h-9 text-sm" autoFocus />
      <div className="flex gap-2">
        <Button size="sm" onClick={() => { handleAddCol(newColName.trim()); setNewColName(""); setAddingCol(false); }} className="flex-1 h-8 text-xs rounded-xl" disabled={!newColName.trim()}>Añadir</Button>
        <button onClick={() => { setAddingCol(false); setNewColName(""); }} className="px-3 rounded-xl border text-muted-foreground hover:bg-secondary transition-colors"><X size={13} /></button>
      </div>
    </div>
  );

  return (
    <>
      <DeleteConfirmDialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) setDeleteTarget(null); }} onConfirm={handleConfirmDelete} isPending={false} description="Se eliminará la tarea permanentemente." />
      <DeleteConfirmDialog open={!!deleteColTarget} onOpenChange={(o) => { if (!o) setDeleteColTarget(null); }} onConfirm={handleConfirmDeleteCol} isPending={false} description={`¿Eliminar la columna "${deleteColTarget}"?`} />

      <Dialog open={!!remindersTask} onOpenChange={(o) => { if (!o) setRemindersTask(null); }}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Recordatorios</DialogTitle>
            <DialogDescription className="truncate">{remindersTask?.title}</DialogDescription>
          </DialogHeader>
          {remindersTask && <PushReminders bare taskId={remindersTask.id} label={remindersTask.title} />}
        </DialogContent>
      </Dialog>

      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={endDrag}
        accessibility={{
          announcements: ANNOUNCEMENTS,
          screenReaderInstructions: { draggable: "Pulsa espacio para levantar la tarjeta, las flechas para moverla y espacio para soltarla." },
        }}
      >
        {isDesktop ? (
          <div className="overflow-x-auto pb-4">
            <div className="flex gap-4 min-w-max items-start">
              <SortableContext items={columns.map(colId)} strategy={horizontalListSortingStrategy}>
                {columns.map((col) => (
                  <KanbanColumn
                    key={col} name={col}
                    count={view[colId(col)]?.length ?? 0}
                    ids={view[colId(col)] ?? []}
                    active={activeColumnOfCard === colId(col)}
                    canReorder={canEdit}
                    onRename={canEdit ? (next) => handleRenameCol(col, next) : undefined}
                    onDelete={canDelete ? () => handleDeleteCol(col) : undefined}
                    footer={renderAddForm(col)}
                  >
                    {renderCards(col)}
                    {(view[colId(col)]?.length ?? 0) === 0 && (
                      <div className="flex flex-col items-center justify-center py-8 text-center">
                        <p className="text-xs text-muted-foreground/50">Sin elementos</p>
                      </div>
                    )}
                  </KanbanColumn>
                ))}
              </SortableContext>
              {canCreate && (addingCol ? addColumnForm : (
                <button onClick={() => setAddingCol(true)}
                  className="flex items-center gap-2 h-10 px-4 rounded-2xl border border-dashed text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/40 transition-colors self-start shrink-0">
                  <Plus size={14} /> Nueva columna
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <div className="flex-1 overflow-x-auto scrollbar-none">
                <div className="flex gap-1 bg-secondary/60 rounded-xl p-1 w-max">
                  {columns.map((col) => {
                    const isActive = col === activeMobileCol;
                    return (
                      <button key={col} onClick={() => setMobileCol(col)}
                        className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                          isActive ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {col}
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center ${
                          isActive ? "bg-white/20" : "bg-background text-muted-foreground"
                        }`}>{view[colId(col)]?.length ?? 0}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              {canCreate && !addingCol && (
                <button
                  onClick={() => setAddingCol(true)}
                  className="w-9 h-9 rounded-xl bg-secondary/60 hover:bg-secondary flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors shrink-0"
                  title="Nueva columna"
                >
                  <Plus size={16} />
                </button>
              )}
            </div>

            {addingCol && canCreate && (
              <div className="bg-card border rounded-2xl p-4 space-y-3">
                <p className="text-xs font-semibold">Nueva columna</p>
                <Input placeholder="Nombre de la columna" value={newColName} onChange={(e) => setNewColName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && newColName.trim()) { handleAddCol(newColName.trim()); setNewColName(""); setAddingCol(false); } if (e.key === "Escape") { setAddingCol(false); setNewColName(""); } }}
                  className="h-10" autoFocus />
                <div className="flex gap-2">
                  <Button className="flex-1 h-10 rounded-xl" disabled={!newColName.trim()} onClick={() => { handleAddCol(newColName.trim()); setNewColName(""); setAddingCol(false); }}>Añadir</Button>
                  <button onClick={() => { setAddingCol(false); setNewColName(""); }} className="px-4 h-10 rounded-xl border text-muted-foreground hover:bg-secondary transition-colors"><X size={14} /></button>
                </div>
              </div>
            )}

            <div className="space-y-2.5 min-h-[200px]">
              <SortableContext items={view[colId(activeMobileCol)] ?? []} strategy={verticalListSortingStrategy}>
                {renderCards(activeMobileCol)}
              </SortableContext>
              {renderAddForm(activeMobileCol)}
              {(view[colId(activeMobileCol)]?.length ?? 0) === 0 && (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-secondary flex items-center justify-center mb-3">
                    <Kanban size={20} className="text-muted-foreground/40" />
                  </div>
                  <p className="text-xs text-muted-foreground">Sin elementos en esta columna</p>
                </div>
              )}
            </div>
          </div>
        )}

        <DragOverlay dropAnimation={DROP_ANIMATION}>
          {activeTask ? (
            <div className="rotate-[1.5deg] scale-[1.02] shadow-2xl rounded-2xl cursor-grabbing">
              <TaskView
                task={activeTask} draggable
                contact={activeTask.contact_id ? (allContacts.find((c) => c.id === activeTask.contact_id) ?? null) : null}
              />
            </div>
          ) : activeType === "column" && activeId != null ? (
            <div className="rounded-2xl border bg-card shadow-2xl px-4 py-3.5 flex items-center gap-2 cursor-grabbing">
              <GripVertical size={14} className="text-muted-foreground/50 shrink-0" />
              <span className="text-sm font-semibold flex-1 truncate">{colName(activeId)}</span>
              <span className="text-[11px] font-semibold text-muted-foreground bg-secondary w-6 h-6 rounded-full flex items-center justify-center shrink-0">
                {view[String(activeId)]?.length ?? 0}
              </span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </>
  );
};

// ─── Nuevo tablero ────────────────────────────────────────────
const CreateBoardDialog = ({
  open, onClose, onCreate,
}: {
  open: boolean; onClose: () => void;
  onCreate: (name: string) => Promise<void>;
}) => {
  const [name, setName]     = useState("");
  const [saving, setSaving] = useState(false);
  const reset = () => { setName(""); setSaving(false); };
  const handleCreate = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try { await onCreate(name.trim()); onClose(); reset(); }
    catch { toast.error("Error al crear el tablero"); }
    finally { setSaving(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { onClose(); reset(); } }}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>Nuevo tablero</DialogTitle>
          <DialogDescription>Empieza con las columnas Por hacer, En progreso y Completado; luego puedes cambiarlas.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5 py-1">
          <label className="text-sm font-medium">Nombre del tablero <span className="text-destructive">*</span></label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: Tareas del equipo"
            className="h-10" autoFocus onKeyDown={(e) => { if (e.key === "Enter") handleCreate(); }} />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => { onClose(); reset(); }}>Cancelar</Button>
          <Button disabled={!name.trim() || saving} onClick={handleCreate} className="gap-2">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Crear tablero
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

// ─── Pantalla principal ───────────────────────────────────────
const CrmTareas = () => {
  const canCreate = true;
  const canEdit   = true;
  const canDelete = true;
  const { data: boards = [], isLoading } = useTaskBoards();
  const { data: contacts = [] }          = useContacts();
  const createBoard = useCreateTaskBoard();
  const updateBoard = useUpdateTaskBoard();
  const deleteBoard = useDeleteTaskBoard();

  // Desde el Inicio se puede abrir un tablero concreto
  const [selectedId, setSelectedId]     = useState<string | null>(() => {
    const id = sessionStorage.getItem(OPEN_BOARD_KEY);
    sessionStorage.removeItem(OPEN_BOARD_KEY);
    return id;
  });
  const [showCreate, setShowCreate]     = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [pickerOpen, setPickerOpen]     = useState(false);

  const selected = useMemo(
    () => boards.find((b) => b.id === selectedId) ?? boards[0] ?? null,
    [boards, selectedId],
  );

  const handleCreate = async (name: string) => {
    const data = await createBoard.mutateAsync({ name, columns: DEFAULT_COLUMNS });
    setSelectedId(data.id);
  };
  const handleUpdateBoard = async (patch: Partial<CrmTaskBoard>) => {
    if (!selected) return;
    await updateBoard.mutateAsync({ id: selected.id, ...patch });
  };
  const handleDeleteBoard = async () => {
    if (!deleteTarget) return;
    try {
      await deleteBoard.mutateAsync({ id: deleteTarget.id });
      setSelectedId(null);
    } catch { toast.error("No se pudo eliminar el tablero"); }
    setDeleteTarget(null);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 size={22} className="animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <>
      <DeleteConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        onConfirm={handleDeleteBoard}
        isPending={deleteBoard.isPending}
        description="Se eliminará el tablero y todas sus tareas permanentemente."
      />
      <CreateBoardDialog open={showCreate} onClose={() => setShowCreate(false)} onCreate={handleCreate} />

      <div className="space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold">Tareas</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Organiza lo pendiente en columnas</p>
          </div>
          {canCreate && (
            <Button onClick={() => setShowCreate(true)} className="h-9 rounded-xl text-sm font-medium px-4 gap-2 shrink-0">
              <Plus size={14} /> Nuevo tablero
            </Button>
          )}
        </div>

        {boards.length === 0 && (
          <div className="flex flex-col items-center justify-center py-24 text-center gap-5">
            <div className="w-16 h-16 rounded-3xl bg-secondary flex items-center justify-center">
              <Kanban size={28} className="text-muted-foreground/40" />
            </div>
            <div className="space-y-1">
              <p className="text-base font-semibold">Sin tableros</p>
              <p className="text-sm text-muted-foreground max-w-xs">
                {canCreate
                  ? "Crea un tablero para organizar tus tareas en columnas."
                  : "Todavía no hay tableros de tareas."}
              </p>
            </div>
            {canCreate && (
              <Button onClick={() => setShowCreate(true)} className="gap-2 rounded-xl px-5 h-10">
                <Plus size={14} /> Crear primer tablero
              </Button>
            )}
          </div>
        )}

        {boards.length > 0 && selected && (
          <>
            <div className="relative">
              <button
                onClick={() => setPickerOpen((v) => !v)}
                className="flex items-center gap-2 h-9 px-3.5 rounded-xl border bg-card hover:bg-secondary/50 transition-colors text-sm font-medium min-w-0 max-w-xs"
              >
                <ListTodo size={14} className="text-muted-foreground shrink-0" />
                <span className="truncate">{selected.name}</span>
                <ChevronDown size={13} className={`text-muted-foreground shrink-0 transition-transform duration-200 ${pickerOpen ? "rotate-180" : ""}`} />
              </button>

              {pickerOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setPickerOpen(false)} />
                  <div className="absolute top-full left-0 mt-1.5 w-64 max-h-80 overflow-y-auto bg-card border rounded-2xl shadow-lg z-20 animate-in fade-in zoom-in-95 duration-100">
                    {boards.map((b) => {
                      const isActive = b.id === selected.id;
                      return (
                        <div key={b.id} className={`flex items-center gap-2 px-3.5 transition-colors ${isActive ? "bg-secondary/40" : "hover:bg-secondary/30"}`}>
                          <button
                            onClick={() => { setSelectedId(b.id); setPickerOpen(false); }}
                            className="flex items-center gap-3 flex-1 min-w-0 py-3 text-left"
                          >
                            <ListTodo size={14} className="text-muted-foreground shrink-0" />
                            <p className={`flex-1 min-w-0 text-sm truncate ${isActive ? "font-semibold" : "font-medium"}`}>{b.name}</p>
                            {isActive && <Check size={13} className="text-primary shrink-0" />}
                          </button>
                          {canDelete && (
                            <button
                              onClick={(e) => { e.stopPropagation(); setDeleteTarget({ id: b.id, name: b.name }); setPickerOpen(false); }}
                              title="Eliminar tablero"
                              className="w-7 h-7 flex items-center justify-center rounded-lg text-muted-foreground/30 hover:text-destructive hover:bg-destructive/10 transition-colors shrink-0"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            <TasksBoard
              key={selected.id}
              board={selected} allContacts={contacts} onUpdateBoard={handleUpdateBoard}
              canCreate={canCreate} canEdit={canEdit} canDelete={canDelete}
            />

            <p className="hidden lg:block text-[11px] text-muted-foreground/60">
              Arrastra las tarjetas entre columnas · Arrastra el asa de una columna para reordenarla · Haz clic en su nombre para renombrarla
            </p>
            <p className="lg:hidden text-[11px] text-muted-foreground/60">
              Mantén pulsada una tarjeta para reordenarla · Usa «Mover» para cambiarla de columna
            </p>
          </>
        )}
      </div>
    </>
  );
};

export default CrmTareas;
