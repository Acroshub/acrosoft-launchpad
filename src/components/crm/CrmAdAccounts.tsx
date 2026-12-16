// Ad Accounts (solo superadmin en su cuenta principal): administrador de Business Managers (BM) de Meta
// y de las Ad Accounts que cuelgan de cada una. Se pega el link y de ahí sale el ID.
// Una Ad Account se marca «en uso» sin que su BM desaparezca. Filas en lectura; todo se edita en un diálogo.
import { useMemo, useState } from "react";
import { Building2, ChevronDown, Copy, ExternalLink, Loader2, Megaphone, Pencil, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/crm/SaleMarginDialog";
import { cn } from "@/lib/utils";
import {
  isDuplicate, useBmAdAccounts, useBusinessManagerMutations, useBusinessManagers,
  type BmAdAccount, type BusinessManager, type NewAdAccount,
} from "@/hooks/useBusinessManagers";
import {
  adAccountLabel, bmAvailability, checkDrafts, newDraft, parseAdAccountLink, parseBmLink,
  type AdAccountDraft, type BmAvailability,
} from "@/lib/businessManagers";

// ─── Piezas ───────────────────────────────────────────────────────────────────

/** ID que se copia con un toque. */
const CopyId = ({ id, className }: { id: string; className?: string }) => (
  <button type="button" title="Copiar ID" aria-label={`Copiar ID ${id}`}
    onClick={async () => {
      try { await navigator.clipboard.writeText(id); toast.success("ID copiado"); } catch { toast.error("No se pudo copiar"); }
    }}
    className={cn("inline-flex items-center gap-1 font-mono text-xs text-muted-foreground tabular-nums hover:text-foreground transition-colors", className)}>
    {id} <Copy size={11} />
  </button>
);

/** Resumen general: cuántas Ad Accounts están libres y cuántas en uso, en una sola barra. */
const Summary = ({ bmCount, free, inUse }: { bmCount: number; free: number; inUse: number }) => {
  const total = free + inUse;
  return (
    <div className="rounded-2xl border bg-card px-5 py-4 space-y-3">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-3xl font-bold tabular-nums tracking-tight leading-none">
            {free}<span className="ml-2 text-sm font-medium text-muted-foreground">{free === 1 ? "libre" : "libres"} de {total}</span>
          </p>
        </div>
        <p className="text-xs text-muted-foreground tabular-nums text-right">
          {bmCount} BM · {inUse} en uso
        </p>
      </div>
      <div className="h-2 rounded-full bg-muted-foreground/15 overflow-hidden" role="img" aria-label={`${free} libres, ${inUse} en uso`}>
        <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: total ? `${(free / total) * 100}%` : "0%" }} />
      </div>
    </div>
  );
};

/** Filtro en forma de chip con su conteo. */
const FilterChip = ({ active, label, count, onClick }: { active: boolean; label: string; count: number; onClick: () => void }) => (
  <button type="button" role="radio" aria-checked={active} onClick={onClick}
    className={cn("h-9 px-3.5 rounded-full border text-sm font-medium whitespace-nowrap transition-colors flex items-center gap-2 shrink-0",
      active ? "bg-foreground text-background border-foreground" : "bg-card text-muted-foreground hover:text-foreground hover:bg-secondary")}>
    {label}
    <span className={cn("text-xs tabular-nums", active ? "text-background/70" : "text-muted-foreground/70")}>{count}</span>
  </button>
);

/** Estado de una Ad Account: «Libre» (verde, la que se puede usar) o «En uso». Un toque lo cambia. */
const UseToggle = ({ inUse, label, onChange }: { inUse: boolean; label: string; onChange: (inUse: boolean) => void }) => (
  <button type="button" role="switch" aria-checked={inUse} aria-label={`En uso: ${label}`} onClick={() => onChange(!inUse)}
    title={inUse ? "Marcar como libre" : "Marcar como en uso"}
    className={cn("h-8 w-[5.25rem] rounded-full border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shrink-0",
      inUse
        ? "bg-secondary text-muted-foreground border-transparent hover:bg-secondary/70"
        : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20")}>
    <span className={cn("h-1.5 w-1.5 rounded-full", inUse ? "bg-muted-foreground/50" : "bg-emerald-500")} />
    {inUse ? "En uso" : "Libre"}
  </button>
);

/** Barra fina bajo el encabezado de una BM: la parte verde es lo que queda libre. */
const BmBar = ({ accounts }: { accounts: BmAdAccount[] }) => {
  const free = accounts.filter((a) => !a.in_use).length;
  return (
    <div className="h-[3px] bg-muted-foreground/15" aria-hidden>
      <div className="h-full bg-emerald-500" style={{ width: accounts.length ? `${(free / accounts.length) * 100}%` : "0%" }} />
    </div>
  );
};

const availabilityText = (v: BmAvailability) =>
  v.kind === "empty" ? <span className="text-muted-foreground">Sin Ad Accounts</span>
    : v.kind === "full" ? <span className="font-semibold text-amber-600 dark:text-amber-400">Todo en uso</span>
    : <span className="font-semibold text-emerald-600 dark:text-emerald-400">{v.free} {v.free === 1 ? "libre" : "libres"}<span className="font-normal text-muted-foreground"> de {v.total}</span></span>;

/** Pie de los diálogos: «Eliminar» pide un segundo toque para confirmar. */
const DialogActions = ({ onDelete, deleteLabel = "Eliminar", saving, canSave }: {
  onDelete?: () => void; deleteLabel?: string; saving: boolean; canSave: boolean;
}) => {
  const [confirm, setConfirm] = useState(false);
  return (
    <DialogFooter className="gap-2 sm:justify-between">
      {onDelete ? (
        <Button type="button" variant="ghost" className="text-destructive hover:text-destructive"
          onClick={() => (confirm ? onDelete() : setConfirm(true))}>
          {confirm ? "¿Seguro? Toca otra vez" : deleteLabel}
        </Button>
      ) : <span />}
      <Button type="submit" disabled={!canSave || saving}>
        {saving && <Loader2 size={14} className="animate-spin mr-2" />}Guardar
      </Button>
    </DialogFooter>
  );
};

/** «Pertenece a esta BM»: se ve en los diálogos para que quede claro de quién cuelga la cuenta. */
const BelongsTo = ({ name }: { name: string }) => (
  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
    <Building2 size={12} /> Dentro de <span className="font-medium text-foreground">{name}</span>
  </p>
);

const IdHint = ({ id, error }: { id?: string; error?: string }) =>
  id ? <p className="text-xs text-muted-foreground tabular-nums">ID {id}</p>
    : error ? <p className="text-xs text-destructive">{error}</p> : null;

// ─── Filas de Ad Accounts (nombre + link) ─────────────────────────────────────

/**
 * Una tarjeta por Ad Account con su nombre y su link. Si se pegan varios links juntos en un link,
 * cada uno pasa a su propia fila.
 */
const AdAccountRows = ({ rows, onChange, taken, autoFocus }: {
  rows: AdAccountDraft[]; onChange: (rows: AdAccountDraft[]) => void; taken?: Set<string>; autoFocus?: boolean;
}) => {
  const checks = useMemo(() => checkDrafts(rows, taken), [rows, taken]);
  const patch = (i: number, p: Partial<AdAccountDraft>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));

  const onPasteUrl = (i: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const tokens = e.clipboardData.getData("text").split(/[\s,;]+/).filter(Boolean);
    if (tokens.length < 2) return;
    e.preventDefault();
    const next = [...rows];
    next[i] = { ...rows[i], url: tokens[0] };
    next.splice(i + 1, 0, ...tokens.slice(1).map((t) => newDraft(t)));
    onChange(next);
  };

  return (
    <div className="space-y-2.5">
      {rows.map((row, i) => {
        const c = checks[i];
        return (
          <div key={row.key} className="rounded-xl border bg-secondary/30 p-3 space-y-2">
            <div className="flex items-center gap-2">
              <Input value={row.name} onChange={(e) => patch(i, { name: e.target.value })} maxLength={120}
                autoFocus={autoFocus && i === 0} placeholder="Nombre de la Ad Account" aria-label={`Nombre de la Ad Account ${i + 1}`}
                className="bg-background" />
              {rows.length > 1 && (
                <button type="button" aria-label={`Quitar Ad Account ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}
                  className="p-1.5 rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors shrink-0">
                  <X size={15} />
                </button>
              )}
            </div>
            <Input type="text" inputMode="url" value={row.url} onChange={(e) => patch(i, { url: e.target.value })}
              onPaste={(e) => onPasteUrl(i, e)} placeholder="Link de la Ad Account" aria-label={`Link de la Ad Account ${i + 1}`}
              spellCheck={false} className="bg-background" />
            <IdHint id={c.kind === "ok" ? c.id : undefined} error={c.kind === "error" ? c.message : undefined} />
          </div>
        );
      })}
      <Button type="button" variant="ghost" size="sm" className="gap-1.5 text-muted-foreground"
        onClick={() => onChange([...rows, newDraft()])}>
        <Plus size={14} /> Otra Ad Account
      </Button>
    </div>
  );
};

/** Lo que se puede guardar de las filas, y si alguna tiene un problema. */
const readRows = (rows: AdAccountDraft[], taken?: Set<string>) => {
  const checks = checkDrafts(rows, taken);
  const accounts: NewAdAccount[] = checks.flatMap((c) => (c.kind === "ok" ? [{ account_id: c.id, url: c.url, name: c.name }] : []));
  return { accounts, hasErrors: checks.some((c) => c.kind === "error") };
};

// ─── Diálogo: BM (nueva o existente) ──────────────────────────────────────────

const BmDialog = ({ bm, taken, onClose }: { bm: BusinessManager | null; taken: Set<string>; onClose: () => void }) => {
  const { addBm, updateBm, removeBm } = useBusinessManagerMutations();
  const [url, setUrl] = useState(bm?.url ?? "");
  const [name, setName] = useState(bm?.name ?? "");
  const [rows, setRows] = useState<AdAccountDraft[]>(() => [newDraft()]);

  const link = url.trim() ? parseBmLink(url) : null;
  const { accounts, hasErrors } = readRows(rows, taken);
  const canSave = !!link && name.trim() !== "" && !hasErrors;
  const saving = addBm.isPending || updateBm.isPending;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!link || !canSave) return;
    try {
      if (bm) await updateBm.mutateAsync({ id: bm.id, bm_id: link.id, url: link.url, name: name.trim() });
      else await addBm.mutateAsync({ bm: { bm_id: link.id, url: link.url, name: name.trim() }, accounts });
      toast.success("Guardado");
      onClose();
    } catch (error) {
      toast.error(isDuplicate(error) ? "Esa BM ya está guardada" : "No se pudo guardar");
    }
  };

  const del = async () => {
    if (!bm) return;
    try { await removeBm.mutateAsync(bm.id); onClose(); } catch { toast.error("No se pudo eliminar"); }
  };

  return (
    <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>{bm ? "Editar BM" : "Nueva BM"}</DialogTitle></DialogHeader>
      <form className="space-y-5" onSubmit={submit}>
        <div className="space-y-3">
          <Field label="Nombre de la BM">
            <Input autoFocus={!bm} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
          </Field>
          <div className="space-y-1.5">
            <Field label="Link de la BM">
              <Input type="text" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)}
                placeholder="https://business.facebook.com/…?business_id=…" spellCheck={false} />
            </Field>
            <IdHint id={link?.id} error={url.trim() && !link ? "No encuentro el ID de la BM en ese link" : undefined} />
          </div>
        </div>
        {!bm && (
          <div className="space-y-2.5">
            <p className="text-xs font-medium text-muted-foreground">Ad Accounts de esta BM</p>
            <AdAccountRows rows={rows} onChange={setRows} taken={taken} />
          </div>
        )}
        {bm && <p className="text-xs text-muted-foreground">Si la eliminas, también se eliminan sus Ad Accounts.</p>}
        <DialogActions onDelete={bm ? del : undefined} deleteLabel="Eliminar BM" saving={saving} canSave={canSave} />
      </form>
    </DialogContent>
  );
};

// ─── Diálogo: añadir Ad Accounts a una BM ─────────────────────────────────────

const AddAccountsDialog = ({ bm, taken, onClose }: { bm: BusinessManager; taken: Set<string>; onClose: () => void }) => {
  const { addAccounts } = useBusinessManagerMutations();
  const [rows, setRows] = useState<AdAccountDraft[]>(() => [newDraft()]);
  const { accounts, hasErrors } = readRows(rows, taken);
  const canSave = accounts.length > 0 && !hasErrors;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    try {
      await addAccounts.mutateAsync({ bmRowId: bm.id, accounts });
      toast.success("Guardado");
      onClose();
    } catch (error) {
      toast.error(isDuplicate(error) ? "Alguna de esas Ad Accounts ya está guardada" : "No se pudo guardar");
    }
  };

  return (
    <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>Nueva Ad Account</DialogTitle></DialogHeader>
      <form className="space-y-4" onSubmit={submit}>
        <BelongsTo name={bm.name} />
        <AdAccountRows autoFocus rows={rows} onChange={setRows} taken={taken} />
        <DialogActions saving={addAccounts.isPending} canSave={canSave} />
      </form>
    </DialogContent>
  );
};

// ─── Diálogo: editar una Ad Account ───────────────────────────────────────────

const AccountDialog = ({ account, bms, onClose }: { account: BmAdAccount; bms: BusinessManager[]; onClose: () => void }) => {
  const { updateAccount, removeAccount } = useBusinessManagerMutations();
  const [url, setUrl] = useState(account.url);
  const [name, setName] = useState(account.name);
  const [bmRowId, setBmRowId] = useState(account.business_manager_id);
  const link = url.trim() ? parseAdAccountLink(url) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!link) return;
    try {
      await updateAccount.mutateAsync({ id: account.id, account_id: link.id, url: link.url, name: name.trim(), business_manager_id: bmRowId });
      toast.success("Guardado");
      onClose();
    } catch (error) {
      toast.error(isDuplicate(error) ? "Esa Ad Account ya está guardada" : "No se pudo guardar");
    }
  };
  const del = async () => {
    try { await removeAccount.mutateAsync(account.id); onClose(); } catch { toast.error("No se pudo eliminar"); }
  };

  return (
    <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>Editar Ad Account</DialogTitle></DialogHeader>
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Nombre">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder={adAccountLabel({ name: "", account_id: account.account_id })} />
        </Field>
        <div className="space-y-1.5">
          <Field label="Link">
            <Input type="text" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} spellCheck={false} />
          </Field>
          <IdHint id={link?.id} error={url.trim() && !link ? "No encuentro el ID de la Ad Account en ese link" : undefined} />
        </div>
        <Field label="BM a la que pertenece">
          <select value={bmRowId} onChange={(e) => setBmRowId(e.target.value)}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {bms.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </Field>
        <DialogActions onDelete={del} saving={updateAccount.isPending} canSave={!!link} />
      </form>
    </DialogContent>
  );
};

// ─── Pantalla ─────────────────────────────────────────────────────────────────

type Editing =
  | { kind: "bm"; bm: BusinessManager | null }
  | { kind: "add"; bm: BusinessManager }
  | { kind: "account"; account: BmAdAccount };

type Filter = "all" | "free" | "full" | "empty";

const CrmAdAccounts = () => {
  const { data: bms = [], isLoading: loadingBms } = useBusinessManagers();
  const { data: accounts = [], isLoading: loadingAccounts } = useBmAdAccounts();
  const { updateAccount } = useBusinessManagerMutations();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const byBm = useMemo(() => {
    const map = new Map<string, BmAdAccount[]>();
    for (const a of accounts) map.set(a.business_manager_id, [...(map.get(a.business_manager_id) ?? []), a]);
    return map;
  }, [accounts]);
  const takenIds = useMemo(() => new Set(accounts.map((a) => a.account_id)), [accounts]);
  const counts = useMemo(() => {
    const c = { all: bms.length, free: 0, full: 0, empty: 0 };
    for (const bm of bms) c[bmAvailability(byBm.get(bm.id) ?? []).kind] += 1;
    return c;
  }, [bms, byBm]);

  const free = accounts.filter((a) => !a.in_use).length;
  const toggleUse = (a: BmAdAccount, in_use: boolean) =>
    updateAccount.mutate({ id: a.id, in_use }, { onError: () => toast.error("No se pudo guardar") });
  const toggleCollapsed = (id: string) =>
    setCollapsed((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  const q = query.trim().toLowerCase();
  const visible = bms.filter((bm) => {
    const list = byBm.get(bm.id) ?? [];
    const kind = bmAvailability(list).kind;
    if (filter !== "all" && kind !== filter) return false;
    if (!q) return true;
    return [bm.name, bm.bm_id, ...list.flatMap((a) => [a.name, a.account_id])].some((t) => t.toLowerCase().includes(q));
  });

  const newBm = () => setEditing({ kind: "bm", bm: null });
  const loading = loadingBms || loadingAccounts;

  return (
    <div className="space-y-5 max-w-7xl">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Ad Accounts</h1>
        <Button className="gap-1.5" onClick={newBm}><Plus size={15} /> Nueva BM</Button>
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 size={18} className="animate-spin text-muted-foreground" /></div>
      ) : bms.length === 0 ? (
        <div className="rounded-2xl border border-dashed py-16 px-6 flex flex-col items-center gap-3 text-center">
          <Megaphone size={28} className="text-muted-foreground/60" />
          <p className="text-sm text-muted-foreground max-w-xs">Aquí vive tu inventario: Business Managers y las Ad Accounts de cada una.</p>
          <Button onClick={newBm} className="gap-1.5"><Plus size={15} /> Agregar tu primera BM</Button>
        </div>
      ) : (
        <>
          <Summary bmCount={bms.length} free={free} inUse={accounts.length - free} />

          <div className="space-y-3">
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar BM o Ad Account" aria-label="Buscar" className="pl-9 bg-card" />
            </div>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Filtrar BM">
              <FilterChip active={filter === "all"} label="Todas" count={counts.all} onClick={() => setFilter("all")} />
              <FilterChip active={filter === "free"} label="Con libres" count={counts.free} onClick={() => setFilter("free")} />
              <FilterChip active={filter === "full"} label="Todo en uso" count={counts.full} onClick={() => setFilter("full")} />
              <FilterChip active={filter === "empty"} label="Sin Ad Accounts" count={counts.empty} onClick={() => setFilter("empty")} />
            </div>
          </div>

          {visible.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">Nada coincide</p>}

          {/* Columnas tipo muro: las tarjetas no dejan huecos aunque tengan alturas distintas. */}
          <div className="gap-4 columns-1 xl:columns-2 2xl:columns-3 [&>*]:mb-4">
            {visible.map((bm) => {
              const list = byBm.get(bm.id) ?? [];
              const shown = q && !(bm.name + bm.bm_id).toLowerCase().includes(q)
                ? list.filter((a) => (a.name + a.account_id).toLowerCase().includes(q)) : list;
              const isCollapsed = collapsed.has(bm.id);
              return (
                <section key={bm.id} className="break-inside-avoid bg-card border rounded-2xl overflow-hidden">
                  {/* ── La BM ── */}
                  <div className="bg-secondary/40">
                    <div className="flex items-start gap-3 px-4 pt-4 pb-3.5">
                      <div aria-hidden className="mt-0.5 h-10 w-10 rounded-xl bg-background border flex items-center justify-center text-muted-foreground shrink-0">
                        <Building2 size={18} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">Business Manager</p>
                          <div className="flex items-center gap-1.5">
                            <p className="text-xs tabular-nums">{availabilityText(bmAvailability(list))}</p>
                            <button type="button" onClick={() => toggleCollapsed(bm.id)} aria-expanded={!isCollapsed}
                              aria-label={`${isCollapsed ? "Mostrar" : "Ocultar"} Ad Accounts de ${bm.name}`}
                              className="p-1 -mr-1 rounded-md text-muted-foreground hover:bg-background hover:text-foreground transition-colors">
                              <ChevronDown size={16} className={cn("transition-transform", isCollapsed && "-rotate-90")} />
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <h2 className="text-base font-semibold truncate">{bm.name}</h2>
                          <button type="button" onClick={() => setEditing({ kind: "bm", bm })} aria-label={`Editar ${bm.name}`}
                            className="p-1 rounded-md text-muted-foreground hover:bg-background hover:text-foreground transition-colors shrink-0">
                            <Pencil size={13} />
                          </button>
                        </div>
                        <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                          <CopyId id={bm.bm_id} />
                          <a href={bm.url} target="_blank" rel="noreferrer" aria-label={`Abrir ${bm.name}`} className="hover:text-foreground"><ExternalLink size={12} /></a>
                        </p>
                      </div>
                    </div>
                    <BmBar accounts={list} />
                  </div>

                  {/* ── Sus Ad Accounts ── */}
                  {!isCollapsed && (
                    <div>
                      {list.length > 0 && (
                        <div className="flex items-center justify-between pl-4 pr-2 h-11 border-b">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
                            Ad Accounts <span className="tabular-nums">{list.length}</span>
                          </p>
                          <Button variant="ghost" size="sm" className="h-8 gap-1 text-muted-foreground hover:text-foreground"
                            onClick={() => setEditing({ kind: "add", bm })} aria-label={`Añadir Ad Account a ${bm.name}`}>
                            <Plus size={14} /> Añadir
                          </Button>
                        </div>
                      )}
                      {list.length === 0 ? (
                        <button type="button" onClick={() => setEditing({ kind: "add", bm })} aria-label={`Añadir Ad Account a ${bm.name}`}
                          className="w-full px-4 py-6 flex items-center justify-center gap-1.5 text-sm text-muted-foreground hover:text-foreground hover:bg-secondary/40 transition-colors">
                          <Plus size={14} /> Añadir la primera Ad Account
                        </button>
                      ) : (
                        <ul className="divide-y">
                          {shown.map((a) => (
                            <li key={a.id} className="flex items-center gap-3 px-4 py-3">
                              <div className="flex-1 min-w-0">
                                <button type="button" onClick={() => setEditing({ kind: "account", account: a })} aria-label={`Editar ${adAccountLabel(a)}`}
                                  className={cn("block max-w-full text-left text-sm font-medium truncate hover:underline", a.in_use && "text-muted-foreground")}>
                                  {adAccountLabel(a)}
                                </button>
                                <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                                  <CopyId id={a.account_id} />
                                  <a href={a.url} target="_blank" rel="noreferrer" aria-label={`Abrir ${adAccountLabel(a)}`} className="hover:text-foreground"><ExternalLink size={12} /></a>
                                </p>
                              </div>
                              <UseToggle inUse={a.in_use} label={adAccountLabel(a)} onChange={(on) => toggleUse(a, on)} />
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => { if (!o) setEditing(null); }}>
        {editing?.kind === "bm" && <BmDialog key={editing.bm?.id ?? "new"} bm={editing.bm} taken={takenIds} onClose={() => setEditing(null)} />}
        {editing?.kind === "add" && <AddAccountsDialog key={editing.bm.id} bm={editing.bm} taken={takenIds} onClose={() => setEditing(null)} />}
        {editing?.kind === "account" && <AccountDialog key={editing.account.id} account={editing.account} bms={bms} onClose={() => setEditing(null)} />}
      </Dialog>
    </div>
  );
};

export default CrmAdAccounts;
