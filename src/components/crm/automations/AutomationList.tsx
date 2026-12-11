// Listado de Automatizaciones (primera vista de la sección).
import { useMemo, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";
import {
  Plus, Search, Loader2, MoreHorizontal, ChevronDown, Pencil, Copy, Trash2, ExternalLink, AlertTriangle, Workflow,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import DeleteConfirmDialog from "@/components/shared/DeleteConfirmDialog";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { useAccount } from "@/hooks/accountContext";
import {
  useAutomations, useCreateAutomation, useDeleteAutomation, useUpdateAutomation,
  type AutomationStatus, type AutomationSummary, type CrmAutomation,
} from "@/hooks/useAutomations";
import { cloneSteps } from "@/lib/automationTree";
import {
  TRIGGER_GROUPS, triggerDef, validateAutomation, type TriggerGroup,
} from "../../../../supabase/functions/_shared/automation-core";
import { GROUP_ICON, TRIGGER_ICON } from "./automationLabels";

// Tipo de disparador para organizar el listado. "none" = todavía sin disparador.
type GroupKey = TriggerGroup | "none";
type GroupFilter = "all" | GroupKey;
const GROUP_ORDER: GroupKey[] = [...TRIGGER_GROUPS, "none"];
const GROUP_TITLE = (g: GroupKey) => (g === "none" ? "Sin disparador" : g);
const GROUP_ICON_OF = (g: GroupKey) => (g === "none" ? TRIGGER_ICON : GROUP_ICON[g]);
const GROUP_FILTER_KEY = "crm_automations_group";
// Secciones plegadas en la vista «Todas» (se recuerdan en este dispositivo)
const COLLAPSED_KEY = "crm_automations_collapsed";

/** Tipos de disparador que tiene una automatización (sin repetir, en orden de aparición). */
const groupsOf = (row: AutomationSummary): GroupKey[] => {
  const out: GroupKey[] = [];
  for (const t of row.triggers) {
    const g = triggerDef(t.type)?.group;
    if (g && !out.includes(g)) out.push(g);
  }
  return out.length ? out : ["none"];
};

const STATUS_LABEL: Record<AutomationStatus, string> = { active: "Activa", paused: "Pausada", draft: "Borrador" };
const STATUS_TONE: Record<AutomationStatus, string> = {
  active: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  paused: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  draft: "bg-secondary text-muted-foreground",
};

type AccountFilter = "all" | "own" | string;

const AutomationList = ({ onOpen }: { onOpen: (id: string) => void }) => {
  const ctx = useAccount();
  const isMain = ctx?.account.isMain ?? true;
  const { data: rows = [], isLoading } = useAutomations();
  const createAutomation = useCreateAutomation();
  const updateAutomation = useUpdateAutomation();
  const deleteAutomation = useDeleteAutomation();

  const [search, setSearch] = useState("");
  const [accountFilter, setAccountFilter] = useState<AccountFilter>("all");
  const [groupFilter, setGroupFilterState] = useState<GroupFilter>(() => {
    const saved = localStorage.getItem(GROUP_FILTER_KEY);
    return saved && (saved === "all" || (GROUP_ORDER as string[]).includes(saved)) ? (saved as GroupFilter) : "all";
  });
  const setGroupFilter = (g: GroupFilter) => {
    setGroupFilterState(g);
    localStorage.setItem(GROUP_FILTER_KEY, g);
  };
  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]");
      return new Set(Array.isArray(saved) ? saved.map(String) : []);
    } catch {
      return new Set();
    }
  });
  const toggleSection = (g: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(g)) next.delete(g); else next.add(g);
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]));
      return next;
    });
  };
  const [toDelete, setToDelete] = useState<AutomationSummary | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Cuentas que aparecen en el listado (solo en la cuenta principal)
  const otherAccounts = useMemo(() => {
    const map = new Map<string, string>();
    rows.filter((r) => !r.is_own).forEach((r) => map.set(r.user_id, r.account_name));
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => accountFilter === "all" || (accountFilter === "own" ? r.is_own : r.user_id === accountFilter))
      .filter((r) => !q || r.name.toLowerCase().includes(q)
        || r.triggers.some((t) => (triggerDef(t.type)?.label ?? "").toLowerCase().includes(q))
        || r.account_name.toLowerCase().includes(q))
      .sort((a, b) => Number(b.is_own) - Number(a.is_own) || a.account_name.localeCompare(b.account_name, "es")
        || b.updated_at.localeCompare(a.updated_at));
  }, [rows, search, accountFilter]);

  // Cuántas hay de cada tipo (una con disparadores de dos tipos cuenta en ambos)
  const groupCounts = useMemo(() => {
    const counts = new Map<GroupKey, number>();
    filtered.forEach((r) => groupsOf(r).forEach((g) => counts.set(g, (counts.get(g) ?? 0) + 1)));
    return counts;
  }, [filtered]);

  // Pestañas: solo los tipos que existen, más el que está elegido aunque quede vacío
  const groupTabs = GROUP_ORDER.filter((g) => groupCounts.has(g) || g === groupFilter);

  // "Todas" = secciones por el tipo del primer disparador; un tipo = las que tienen alguno de ese tipo
  const sections = useMemo((): { group: GroupKey; rows: AutomationSummary[] }[] => {
    if (groupFilter !== "all") {
      return [{ group: groupFilter, rows: filtered.filter((r) => groupsOf(r).includes(groupFilter)) }];
    }
    return GROUP_ORDER
      .map((g) => ({ group: g, rows: filtered.filter((r) => groupsOf(r)[0] === g) }))
      .filter((s) => s.rows.length > 0);
  }, [filtered, groupFilter]);
  const visibleCount = sections.reduce((n, s) => n + s.rows.length, 0);

  const handleCreate = async () => {
    try {
      const a = await createAutomation.mutateAsync({});
      onOpen(a.id);
    } catch (e) {
      toast.error("No se pudo crear la automatización", { description: (e as Error).message });
    }
  };

  const fetchFull = async (id: string) => {
    const { data, error } = await supabase.from("crm_automations").select("*").eq("id", id).single();
    if (error) throw error;
    return data as CrmAutomation;
  };

  const handleToggle = async (row: AutomationSummary, on: boolean) => {
    setBusyId(row.id);
    try {
      if (on) {
        // Igual que en el editor: no se activa si le falta algo
        const full = await fetchFull(row.id);
        const problems = validateAutomation({
          triggers: Array.isArray(full.triggers) ? full.triggers : [],
          steps: Array.isArray(full.steps) ? full.steps : [],
        });
        if (problems.length) {
          toast.error("Falta completar la automatización", { description: problems[0] });
          return;
        }
      }
      await updateAutomation.mutateAsync({ id: row.id, status: on ? "active" : "paused" });
      toast.success(on ? "Automatización activada" : "Automatización pausada");
    } catch (e) {
      toast.error("No se pudo cambiar el estado", { description: (e as Error).message });
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicate = async (row: AutomationSummary) => {
    setBusyId(row.id);
    try {
      const full = await fetchFull(row.id);
      await createAutomation.mutateAsync({
        name: `${full.name} (copia)`,
        // Se copia lo último que se estaba editando (borrador si lo hay)
        triggers: (full.draft ?? full).triggers ?? [],
        steps: cloneSteps((full.draft ?? full).steps ?? []),
      });
      toast.success("Automatización duplicada como borrador");
    } catch (e) {
      toast.error("No se pudo duplicar", { description: (e as Error).message });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    try {
      await deleteAutomation.mutateAsync(toDelete.id);
      toast.success("Automatización eliminada");
      setToDelete(null);
    } catch (e) {
      toast.error("No se pudo eliminar", { description: (e as Error).message });
    }
  };

  const openElsewhere = (row: AutomationSummary) =>
    ctx?.switchAccount(row.user_id, { view: "comunicaciones", openAutomationId: row.id });
  const open = (row: AutomationSummary) => {
    if (row.is_own) onOpen(row.id);
    else openElsewhere(row);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Automatizaciones</h1>
          <p className="text-sm text-muted-foreground">
            Notificaciones push, emails y WhatsApp que se envían solos cuando pasa algo.
          </p>
        </div>
        <Button onClick={handleCreate} disabled={createAutomation.isPending} className="gap-1.5 shrink-0">
          {createAutomation.isPending ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
          Nueva automatización
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nombre o disparador" className="pl-9" />
        </div>
        {isMain && otherAccounts.length > 0 && (
          <Select value={accountFilter} onValueChange={setAccountFilter}>
            <SelectTrigger className="sm:w-56"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas las cuentas</SelectItem>
              <SelectItem value="own">Esta cuenta</SelectItem>
              {otherAccounts.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>

      {!isLoading && rows.length > 0 && (
        <div className="-mx-1 px-1 overflow-x-auto scrollbar-none">
          <div className="flex gap-1.5 w-max" role="tablist" aria-label="Tipo de disparador">
            {(["all", ...groupTabs] as GroupFilter[]).map((g) => {
              const active = groupFilter === g;
              const Icon = g === "all" ? Workflow : GROUP_ICON_OF(g);
              const count = g === "all" ? filtered.length : groupCounts.get(g) ?? 0;
              return (
                <button
                  key={g}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setGroupFilter(g)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors",
                    active
                      ? "bg-foreground text-background border-foreground"
                      : "bg-card text-muted-foreground hover:text-foreground hover:border-foreground/30",
                  )}
                >
                  <Icon size={13} />
                  {g === "all" ? "Todas" : GROUP_TITLE(g)}
                  <span className={cn("tabular-nums", active ? "opacity-70" : "opacity-60")}>{count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-16"><Loader2 size={22} className="animate-spin text-muted-foreground" /></div>
      ) : visibleCount === 0 ? (
        <div className="rounded-2xl border border-dashed py-14 px-6 text-center space-y-3">
          <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
            <Workflow size={20} />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-medium">
              {!rows.length
                ? "Todavía no hay automatizaciones"
                : filtered.length && groupFilter !== "all"
                  ? `No hay automatizaciones de ${GROUP_TITLE(groupFilter)}`
                  : "Nada coincide con la búsqueda"}
            </p>
            {!rows.length && (
              <p className="text-xs text-muted-foreground">Crea una para avisar de formularios, citas, ventas o mensajes de WhatsApp.</p>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {sections.map(({ group, rows: sectionRows }) => {
            const SectionIcon = GROUP_ICON_OF(group);
            // Al buscar se ven todas las coincidencias, aunque la sección esté plegada.
            const open = groupFilter !== "all" || !!search.trim() || !collapsed.has(group);
            return (
              <section key={group} className="space-y-2.5">
                {groupFilter === "all" && (
                  <h2>
                    <button
                      type="button"
                      onClick={() => toggleSection(group)}
                      aria-expanded={open}
                      className="flex items-center gap-2 -mx-1.5 px-1.5 py-1 rounded-md text-xs font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                    >
                      <SectionIcon size={14} />
                      {GROUP_TITLE(group)}
                      <span className="font-normal tabular-nums">{sectionRows.length}</span>
                      <ChevronDown size={14} className={cn("transition-transform", !open && "-rotate-90")} />
                    </button>
                  </h2>
                )}
                {open && (
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {sectionRows.map(renderCard)}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      <DeleteConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => { if (!o) setToDelete(null); }}
        onConfirm={handleDelete}
        isPending={deleteAutomation.isPending}
        description={toDelete ? `Se eliminará «${toDelete.name}» y dejará de enviar sus avisos. Lo que esté esperando en ella se cancela.` : undefined}
      />
    </div>
  );

  function renderCard(row: AutomationSummary) {
    const def = triggerDef(row.triggers[0]?.type);
    const Icon = def ? GROUP_ICON[def.group] : TRIGGER_ICON;
    const triggerText = def
      ? `${def.label}${row.triggers.length > 1 ? ` y ${row.triggers.length - 1} más` : ""}`
      : "Sin disparador";
    const busy = busyId === row.id;
    return (
      <div
        key={row.id}
        role="button"
        tabIndex={0}
        onClick={() => open(row)}
        onKeyDown={(e) => { if (e.key === "Enter") open(row); }}
        className="group rounded-2xl border bg-card p-4 flex flex-col gap-3 cursor-pointer transition-all hover:border-primary/40 hover:shadow-sm"
      >
        <div className="flex items-start gap-3">
          <span className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Icon size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold leading-snug line-clamp-2 break-words">{row.name}</p>
            <p className="text-xs text-muted-foreground truncate mt-0.5">{triggerText}</p>
          </div>
          {row.is_own ? (
            <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
              {busy ? (
                <Loader2 size={15} className="animate-spin text-muted-foreground m-1.5" />
              ) : row.status !== "draft" && (
                // Pausar / reanudar lo publicado. Un borrador se publica desde el editor.
                <Switch
                  checked={row.status === "active"}
                  onCheckedChange={(on) => handleToggle(row, on)}
                  aria-label={row.status === "active" ? "Pausar" : "Activar"}
                />
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" aria-label="Más opciones" className="p-1.5 rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground">
                    <MoreHorizontal size={16} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => onOpen(row.id)}><Pencil size={14} className="mr-2" />Editar</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => handleDuplicate(row)}><Copy size={14} className="mr-2" />Duplicar</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => setToDelete(row)} className="text-destructive focus:text-destructive">
                    <Trash2 size={14} className="mr-2" />Eliminar
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : (
            <span className="shrink-0 text-muted-foreground group-hover:text-primary p-1" title={`Abrir en ${row.account_name}`}>
              <ExternalLink size={15} />
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className={cn("rounded-full px-2 py-0.5 font-medium", STATUS_TONE[row.status])}>{STATUS_LABEL[row.status]}</span>
          {row.has_draft && row.status !== "draft" && (
            <span className="rounded-full px-2 py-0.5 font-medium bg-amber-500/10 text-amber-700 dark:text-amber-400">Cambios sin publicar</span>
          )}
          {isMain && (
            <span className={cn("rounded-full px-2 py-0.5 font-medium",
              row.is_own ? "bg-secondary text-muted-foreground" : "bg-sky-500/10 text-sky-700 dark:text-sky-400")}>
              {row.is_own ? "Esta cuenta" : row.account_name}
            </span>
          )}
          {row.errors_count > 0 && (
            <span
              className="rounded-full px-2 py-0.5 font-medium bg-destructive/10 text-destructive inline-flex items-center gap-1"
              title={row.last_error ?? undefined}
            >
              <AlertTriangle size={11} /> {row.errors_count} {row.errors_count === 1 ? "error" : "errores"}
            </span>
          )}
        </div>

        <div className="mt-auto pt-2 border-t flex items-center justify-between text-[11px] text-muted-foreground">
          <span>{row.runs_count} {row.runs_count === 1 ? "ejecución" : "ejecuciones"}</span>
          <span>
            {row.last_run_at
              ? `Última ${formatDistanceToNow(new Date(row.last_run_at), { addSuffix: true, locale: es })}`
              : "Sin ejecuciones"}
          </span>
        </div>
        {!row.is_own && (
          <p className="-mt-1 text-[11px] text-muted-foreground">Se edita dentro de {row.account_name}.</p>
        )}
      </div>
    );
  }
};

export default AutomationList;
