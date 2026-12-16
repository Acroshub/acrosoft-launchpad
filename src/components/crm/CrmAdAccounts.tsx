// Ad Accounts (solo superadmin en su cuenta principal): administrador de Business Managers (BM) de Meta
// y de las Ad Accounts que cuelgan de cada una. Se pega el link y de ahí sale el ID.
// Una Ad Account se marca «en uso» sin que su BM desaparezca. Filas en lectura; todo se edita en un diálogo.
import { useMemo, useState } from "react";
import { Building2, ChevronDown, Copy, ExternalLink, Loader2, Megaphone, Pencil, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Segmented } from "@/components/crm/SaleMarginDialog";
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

const Stat = ({ label, value, tone }: { label: string; value: number; tone?: "good" | "warn" }) => (
  <div className="rounded-2xl border bg-card px-4 py-3">
    <p className="text-xs text-muted-foreground">{label}</p>
    <p className={cn("mt-0.5 text-2xl font-bold tabular-nums tracking-tight",
      tone === "good" && "text-emerald-600 dark:text-emerald-400", tone === "warn" && "text-amber-600 dark:text-amber-400")}>{value}</p>
  </div>
);

/** Resumen de una BM: texto + una barrita con un tramo por Ad Account. */
const Availability = ({ value, accounts }: { value: BmAvailability; accounts: BmAdAccount[] }) => {
  const text = value.kind === "empty" ? <span className="text-muted-foreground">Sin Ad Accounts</span>
    : value.kind === "full" ? <span className="font-medium text-amber-600 dark:text-amber-400">Todo en uso</span>
    : <span className="font-medium text-emerald-600 dark:text-emerald-400">{value.free} {value.free === 1 ? "libre" : "libres"} <span className="font-normal text-muted-foreground">de {value.total}</span></span>;
  return (
    <div className="text-right space-y-1.5">
      <p className="text-xs tabular-nums">{text}</p>
      {accounts.length > 0 && (
        <div className="flex gap-0.5 justify-end" aria-hidden>
          {accounts.slice(0, 20).map((a) => (
            <span key={a.id} className={cn("h-1.5 w-4 rounded-full", a.in_use ? "bg-muted-foreground/25" : "bg-emerald-500")} />
          ))}
        </div>
      )}
    </div>
  );
};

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

  const free = accounts.filter((a) => !a.in_use).length;
  const toggleUse = (a: BmAdAccount, in_use: boolean) =>
    updateAccount.mutate({ id: a.id, in_use }, { onError: () => toast.error("No se pudo guardar") });
  const toggleCollapsed = (id: string) =>
    setCollapsed((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  const q = query.trim().toLowerCase();
  const visible = bms.filter((bm) => {
    const list = byBm.get(bm.id) ?? [];
    const kind = bmAvailability(list).kind;
    if (filter === "free" && kind !== "free") return false;
    if (filter === "full" && kind !== "full") return false;
    if (filter === "empty" && kind !== "empty") return false;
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
          <div className="grid grid-cols-3 gap-3 max-w-3xl">
            <Stat label="BM" value={bms.length} />
            <Stat label="Ad Accounts libres" value={free} tone={free > 0 ? "good" : undefined} />
            <Stat label="En uso" value={accounts.length - free} tone={accounts.length - free > 0 ? "warn" : undefined} />
          </div>

          <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar BM o Ad Account" aria-label="Buscar" className="pl-9" />
            </div>
            <Segmented<Filter> value={filter} onChange={setFilter} className="shrink-0 h-10 items-center overflow-x-auto"
              options={[{ value: "all", label: "Todas" }, { value: "free", label: "Con libres" }, { value: "full", label: "Todo en uso" }, { value: "empty", label: "Sin Ad Accounts" }]} />
          </div>

          {visible.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">Nada coincide</p>}

          <div className="grid gap-4 xl:grid-cols-2 2xl:grid-cols-3 items-start">
            {visible.map((bm) => {
              const list = byBm.get(bm.id) ?? [];
              const shown = q && !(bm.name + bm.bm_id).toLowerCase().includes(q)
                ? list.filter((a) => (a.name + a.account_id).toLowerCase().includes(q)) : list;
              const isCollapsed = collapsed.has(bm.id);
              return (
                <section key={bm.id} className="bg-card border rounded-2xl overflow-hidden">
                  {/* ── La BM ── */}
                  <div className="flex items-start gap-3 px-4 py-4 bg-secondary/40">
                    <button type="button" onClick={() => toggleCollapsed(bm.id)} aria-expanded={!isCollapsed}
                      aria-label={`${isCollapsed ? "Mostrar" : "Ocultar"} Ad Accounts de ${bm.name}`}
                      className="mt-0.5 h-9 w-9 rounded-lg bg-background border flex items-center justify-center text-muted-foreground hover:text-foreground shrink-0">
                      <Building2 size={16} />
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1">
                        <h2 className="text-sm font-semibold truncate">{bm.name}</h2>
                        <button type="button" onClick={() => setEditing({ kind: "bm", bm })} aria-label={`Editar ${bm.name}`}
                          className="p-1 rounded-md text-muted-foreground hover:bg-background hover:text-foreground transition-colors shrink-0">
                          <Pencil size={13} />
                        </button>
                      </div>
                      <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                        <span>BM</span><CopyId id={bm.bm_id} />
                        <a href={bm.url} target="_blank" rel="noreferrer" aria-label={`Abrir ${bm.name}`} className="hover:text-foreground"><ExternalLink size={12} /></a>
                      </p>
                    </div>
                    <Availability value={bmAvailability(list)} accounts={list} />
                    <button type="button" onClick={() => toggleCollapsed(bm.id)} aria-hidden tabIndex={-1}
                      className="mt-1 text-muted-foreground hover:text-foreground">
                      <ChevronDown size={16} className={cn("transition-transform", isCollapsed && "-rotate-90")} />
                    </button>
                  </div>

                  {/* ── Sus Ad Accounts ── */}
                  {!isCollapsed && (
                    <div className="border-t">
                      {shown.length > 0 && (
                        <ul className="ml-8 border-l divide-y">
                          {shown.map((a) => (
                            <li key={a.id} className="flex items-center gap-3 pl-4 pr-4 py-3">
                              <span aria-hidden className={cn("h-2 w-2 rounded-full shrink-0", a.in_use ? "bg-muted-foreground/30" : "bg-emerald-500")} />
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
                              <label className="flex items-center gap-2 text-xs shrink-0">
                                <span className={cn("w-10 text-right", a.in_use ? "text-muted-foreground" : "text-emerald-600 dark:text-emerald-400")}>{a.in_use ? "En uso" : "Libre"}</span>
                                <Switch checked={a.in_use} onCheckedChange={(on) => toggleUse(a, on)} aria-label={`En uso: ${adAccountLabel(a)}`} />
                              </label>
                            </li>
                          ))}
                        </ul>
                      )}
                      {list.length === 0 && <p className="px-5 py-4 text-sm text-muted-foreground">Esta BM aún no tiene Ad Accounts</p>}
                      <button type="button" onClick={() => setEditing({ kind: "add", bm })}
                        className="w-full border-t px-5 py-3 text-left text-sm text-muted-foreground hover:text-foreground hover:bg-secondary/40 transition-colors flex items-center gap-1.5">
                        <Plus size={14} /> Añadir Ad Account a {bm.name}
                      </button>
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
