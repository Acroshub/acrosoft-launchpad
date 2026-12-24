// Expandlogy (solo superadmin en su cuenta principal): horas y proyectos trabajados, en tablas como hojas de Excel.
// Cerrar una tabla la manda a «Ocultos» y abre otra. El link público y el de pago son uno solo; se ve la tabla elegida.
import { useMemo, useState } from "react";
import { AlertTriangle, Archive, ArchiveRestore, ChevronDown, Clipboard, Copy, ExternalLink, Eye, Link2, Loader2, Pencil, Plus, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Field, Segmented } from "@/components/crm/SaleMarginDialog";
import { WorkSummary, WorkTable } from "@/components/expandlogy/WorkStatement";
import {
  useWorkEntries, useWorkLogMutations, useWorkRates, useWorkSheets, useWorkStatementConfig,
  type WorkEntry, type WorkSheet, type WorkStatementConfig,
} from "@/hooks/useWorkLog";
import { cn } from "@/lib/utils";
import { fmtNum, parseNum } from "@/lib/profitability";
import {
  DEFAULT_DESCRIPTION, DEFAULT_JOB, FIRST_YEAR, KIND_LABEL, lineAmount, money, newPublicToken, normalizePaymentUrl, paymentMessage,
  rateYears, summarizeWork, todayKey, yearOf, type WorkKind, type WorkLine, type WorkRate,
} from "@/lib/workStatement";

const digits = (v: string) => v.replace(/\D/g, "");
const MAX_MINUTES = 60000;
const publicUrl = (token: string) => `${window.location.origin}/expandlogy/${token}`;

// ─── Diálogo: trabajo ─────────────────────────────────────────────────────────

const EntryDialog = ({ entry, sheetId, rates, onClose }: {
  entry: WorkEntry | null; sheetId: string; rates: WorkRate[]; onClose: () => void;
}) => {
  const { saveEntry, removeEntry } = useWorkLogMutations();
  const [date, setDate] = useState(entry?.work_date ?? todayKey());
  const [job, setJob] = useState(entry?.job ?? DEFAULT_JOB);
  const [description, setDescription] = useState(entry?.description ?? DEFAULT_DESCRIPTION);
  const [kind, setKind] = useState<WorkKind>(entry?.kind ?? "normal");
  const [hours, setHours] = useState(entry?.minutes ? String(Math.floor(entry.minutes / 60)) : "");
  const [mins, setMins] = useState(entry?.minutes ? String(entry.minutes % 60) : "");
  const [amount, setAmount] = useState(entry?.amount ? fmtNum(entry.amount) : "");

  const isProject = kind === "project";
  const minutes = Number(hours || 0) * 60 + Number(mins || 0);
  const projectAmount = Math.round(parseNum(amount) * 100) / 100;
  const line: WorkLine = {
    work_date: date, job: job.trim(), description: description.trim(), kind,
    minutes: isProject ? null : minutes, amount: isProject ? projectAmount : null,
  };
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date) && yearOf(date) >= FIRST_YEAR && line.job !== ""
    && (isProject ? projectAmount > 0 : minutes > 0 && minutes <= MAX_MINUTES && Number(mins || 0) < 60);
  const total = valid ? lineAmount(line, rates) : 0;
  const busy = saveEntry.isPending || removeEntry.isPending;

  const save = async (another: boolean) => {
    if (!valid || busy) return;
    try {
      await saveEntry.mutateAsync({ id: entry?.id, ...line, sheet_id: sheetId });
      toast.success("Guardado");
      if (!another) { onClose(); return; }
      // Se conservan fecha, trabajo y tipo: sirve para cargar varios seguidos
      setHours(""); setMins(""); setAmount("");
    } catch {
      toast.error("No se pudo guardar");
    }
  };
  const remove = async () => {
    if (!entry || busy) return;
    try {
      await removeEntry.mutateAsync(entry.id);
      toast.success("Eliminado");
      onClose();
    } catch {
      toast.error("No se pudo eliminar");
    }
  };

  return (
    <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>{entry ? "Editar trabajo" : "Nuevo trabajo"}</DialogTitle></DialogHeader>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(false); }}>
        <Field label="Fecha"><Input type="date" value={date} min={`${FIRST_YEAR}-01-01`} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Trabajo"><Input value={job} onChange={(e) => setJob(e.target.value)} maxLength={160} /></Field>
        <Field label="Descripción">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={2} />
        </Field>
        <Segmented<WorkKind> value={kind} onChange={setKind} className="w-full"
          options={(["normal", "overtime", "project"] as const).map((k) => ({ value: k, label: KIND_LABEL[k] }))} />
        {isProject ? (
          <Field label="Monto ($)">
            <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" className="tabular-nums" />
          </Field>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Horas">
              <Input inputMode="numeric" value={hours} onChange={(e) => setHours(digits(e.target.value).slice(0, 3))} placeholder="0" className="tabular-nums" />
            </Field>
            <Field label="Minutos">
              <Input inputMode="numeric" value={mins} placeholder="0" className="tabular-nums"
                onChange={(e) => { const v = digits(e.target.value).slice(0, 2); setMins(Number(v) > 59 ? "59" : v); }} />
            </Field>
          </div>
        )}
        <div className="rounded-xl bg-secondary/50 px-4 py-3 flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Monto</span>
          <span className="font-semibold tabular-nums">{total === null ? `Falta la tarifa ${date.slice(0, 4)}` : money(total)}</span>
        </div>
        <button type="submit" hidden />
      </form>
      <DialogFooter className="gap-2 sm:justify-between">
        {entry
          ? <Button variant="ghost" onClick={remove} disabled={busy} className="text-destructive hover:text-destructive">Eliminar</Button>
          : <Button variant="outline" onClick={() => save(true)} disabled={!valid || busy}>Guardar y agregar otro</Button>}
        <Button onClick={() => save(false)} disabled={!valid || busy}>Guardar</Button>
      </DialogFooter>
    </DialogContent>
  );
};

// ─── Diálogo: tarifas ─────────────────────────────────────────────────────────

const RatesDialog = ({ years, rates, onClose }: { years: number[]; rates: WorkRate[]; onClose: () => void }) => {
  const { saveRates } = useWorkLogMutations();
  const [draft, setDraft] = useState(() => years.map((year) => {
    const r = rates.find((x) => x.year === year);
    return { year, normal: r?.normal_rate ? fmtNum(r.normal_rate) : "", overtime: r?.overtime_rate ? fmtNum(r.overtime_rate) : "" };
  }));
  const set = (year: number, patch: { normal?: string; overtime?: string }) =>
    setDraft((d) => d.map((r) => (r.year === year ? { ...r, ...patch } : r)));
  const toRate = (v: string) => Math.round(parseNum(v) * 100) / 100 || null;

  const save = async () => {
    if (saveRates.isPending) return;
    try {
      await saveRates.mutateAsync(draft.map((r) => ({ year: r.year, normal_rate: toRate(r.normal), overtime_rate: toRate(r.overtime) })));
      toast.success("Guardado");
      onClose();
    } catch {
      toast.error("No se pudo guardar");
    }
  };

  return (
    <DialogContent className="sm:max-w-sm" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>Tarifas por hora</DialogTitle></DialogHeader>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="grid grid-cols-[3.5rem_1fr_1fr] gap-3 text-xs font-medium text-muted-foreground">
          <span>Año</span><span>Normal ($)</span><span>Extra ($)</span>
        </div>
        {draft.map((r) => (
          <div key={r.year} className="grid grid-cols-[3.5rem_1fr_1fr] gap-3 items-center">
            <span className="text-sm font-semibold tabular-nums">{r.year}</span>
            <Input inputMode="decimal" value={r.normal} placeholder="0" aria-label={`Hora normal ${r.year}`} className="tabular-nums"
              onChange={(e) => set(r.year, { normal: e.target.value })} />
            <Input inputMode="decimal" value={r.overtime} placeholder="0" aria-label={`Hora extra ${r.year}`} className="tabular-nums"
              onChange={(e) => set(r.year, { overtime: e.target.value })} />
          </div>
        ))}
        <button type="submit" hidden />
      </form>
      <DialogFooter><Button onClick={save} disabled={saveRates.isPending}>Guardar</Button></DialogFooter>
    </DialogContent>
  );
};

// ─── Diálogo: tabla ───────────────────────────────────────────────────────────

const SheetDialog = ({ sheet, defaultName, onSaved, onClose }: {
  /** null = nueva */
  sheet: WorkSheet | null; defaultName: string; onSaved: (id: string) => void; onClose: () => void;
}) => {
  const { saveSheet, removeSheet, saveConfig } = useWorkLogMutations();
  const [id] = useState(() => sheet?.id ?? crypto.randomUUID());
  const [name, setName] = useState(sheet?.name ?? defaultName);
  const [show, setShow] = useState(true);
  const busy = saveSheet.isPending || saveConfig.isPending || removeSheet.isPending;
  const valid = name.trim() !== "";

  const save = async () => {
    if (!valid || busy) return;
    try {
      await saveSheet.mutateAsync({ id, isNew: !sheet, name: name.trim() });
      if (!sheet && show) await saveConfig.mutateAsync({ public_sheet_id: id });
      toast.success("Guardado");
      onSaved(id);
      onClose();
    } catch {
      toast.error("No se pudo guardar");
    }
  };
  const remove = () => removeSheet.mutateAsync(id)
    .then(() => { toast.success("Eliminada"); onClose(); }).catch(() => toast.error("No se pudo eliminar"));

  return (
    <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>{sheet ? "Editar tabla" : "Nueva tabla"}</DialogTitle></DialogHeader>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="Nombre"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
        {!sheet && (
          <label className="flex items-center justify-between text-sm font-medium">
            Mostrar en el link público <Switch checked={show} onCheckedChange={setShow} aria-label="Mostrar en el link público" />
          </label>
        )}
        <button type="submit" hidden />
      </form>
      <DialogFooter className="gap-2 sm:justify-between">
        {sheet ? (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" disabled={busy} className="text-destructive hover:text-destructive">Eliminar</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>¿Eliminar «{sheet.name}»?</AlertDialogTitle>
                <AlertDialogDescription>Se borran también todos sus trabajos. No se puede deshacer.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={remove}>Eliminar</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : <span />}
        <Button onClick={save} disabled={!valid || busy}>Guardar</Button>
      </DialogFooter>
    </DialogContent>
  );
};

// ─── Diálogo: cerrar tabla ────────────────────────────────────────────────────

/** Manda la tabla a «Ocultos» y abre la siguiente, que pasa a ser siempre la del link público. */
const CloseSheetDialog = ({ sheet, defaultName, onClosed, onClose }: {
  sheet: WorkSheet; defaultName: string; onClosed: (newId: string) => void; onClose: () => void;
}) => {
  const { saveSheet, saveConfig } = useWorkLogMutations();
  const [newId] = useState(() => crypto.randomUUID());
  const [name, setName] = useState(defaultName);
  const busy = saveSheet.isPending || saveConfig.isPending;

  const save = async () => {
    if (!name.trim() || busy) return;
    try {
      // La vieja se oculta al final: si algo falla antes, sigue a la vista y se puede reintentar
      await saveSheet.mutateAsync({ id: newId, isNew: true, name: name.trim() });
      await saveConfig.mutateAsync({ public_sheet_id: newId });
      await saveSheet.mutateAsync({ id: sheet.id, hidden_at: new Date().toISOString() });
      toast.success(`«${sheet.name}» está en Ocultos`);
      onClosed(newId);
      onClose();
    } catch {
      toast.error("No se pudo cerrar");
    }
  };

  return (
    <DialogContent className="sm:max-w-sm" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>Cerrar «{sheet.name}»</DialogTitle></DialogHeader>
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="Nombre de la nueva tabla"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
        <button type="submit" hidden />
      </form>
      <DialogFooter><Button onClick={save} disabled={!name.trim() || busy}>Cerrar y abrir nueva</Button></DialogFooter>
    </DialogContent>
  );
};

// ─── Diálogo: link público ────────────────────────────────────────────────────

const ShareDialog = ({ config, sheets, currentId, onClose }: {
  config: WorkStatementConfig; sheets: WorkSheet[]; currentId: string; onClose: () => void;
}) => {
  const { saveConfig } = useWorkLogMutations();
  const url = config.public_token ? publicUrl(config.public_token) : "";

  const [pay, setPay] = useState(config.payment_url ?? "");
  const payUrl = normalizePaymentUrl(pay);
  const invalid = pay.trim() !== "" && !payUrl;
  const savePay = () => { if (!invalid && !saveConfig.isPending) save({ payment_url: payUrl }).then((ok) => { if (ok) onClose(); }); };

  const save = (patch: Partial<WorkStatementConfig>) => saveConfig.mutateAsync(patch)
    .then(() => { toast.success("Guardado"); return true; }).catch(() => { toast.error("No se pudo guardar"); return false; });
  const toggle = (on: boolean) => save(on
    ? { public_token: newPublicToken(), public_sheet_id: config.public_sheet_id ?? currentId }
    : { public_token: null });
  const copy = () => navigator.clipboard.writeText(url)
    .then(() => toast.success("Link copiado")).catch(() => toast.error("No se pudo copiar"));

  return (
    <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>Compartir</DialogTitle></DialogHeader>
      <div className="space-y-5">
        <label className="flex items-center justify-between text-sm font-medium">
          Link público (solo lectura)
          <Switch checked={!!config.public_token} onCheckedChange={toggle} disabled={saveConfig.isPending} aria-label="Link público" />
        </label>
        {url && (
          <>
            <div className="flex gap-2">
              <Input readOnly value={url} aria-label="Link para compartir" onFocus={(e) => e.currentTarget.select()} />
              <Button type="button" variant="outline" size="icon" className="shrink-0" onClick={copy} aria-label="Copiar link"><Copy size={15} /></Button>
              <Button type="button" variant="outline" size="icon" className="shrink-0" asChild>
                <a href={url} target="_blank" rel="noopener noreferrer" aria-label="Abrir link"><ExternalLink size={15} /></a>
              </Button>
            </div>
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">Tabla visible</span>
              <Select value={config.public_sheet_id ?? ""} onValueChange={(id) => save({ public_sheet_id: id })} disabled={saveConfig.isPending}>
                <SelectTrigger aria-label="Tabla visible"><SelectValue placeholder="Elige una tabla" /></SelectTrigger>
                <SelectContent>{sheets.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </>
        )}
        <form onSubmit={(e) => { e.preventDefault(); savePay(); }}>
          <Field label="Link de pago">
            <Input inputMode="url" value={pay} onChange={(e) => setPay(e.target.value)} placeholder="https://" maxLength={1900} aria-invalid={invalid} />
            {invalid && <span className="block text-xs text-destructive">Ese link no es válido</span>}
          </Field>
        </form>
      </div>
      <DialogFooter><Button onClick={savePay} disabled={invalid || saveConfig.isPending}>Guardar</Button></DialogFooter>
    </DialogContent>
  );
};

// ─── Pantalla ─────────────────────────────────────────────────────────────────

const CrmExpandlogy = () => {
  const sheetsQ = useWorkSheets();
  const entriesQ = useWorkEntries();
  const ratesQ = useWorkRates();
  const configQ = useWorkStatementConfig();
  const { saveSheet } = useWorkLogMutations();
  const [dialog, setDialog] = useState<"new" | "rates" | "share" | "newSheet" | "editSheet" | "closeSheet" | WorkEntry | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const queries = [sheetsQ, entriesQ, ratesQ, configQ];
  const sheets = useMemo(() => sheetsQ.data ?? [], [sheetsQ.data]);
  const rates = useMemo(() => ratesQ.data ?? [], [ratesQ.data]);
  const publicId = configQ.data?.public_sheet_id ?? null;
  const visible = sheets.filter((s) => !s.hidden_at);
  const hidden = sheets.filter((s) => s.hidden_at);
  const sheet = sheets.find((s) => s.id === selectedId) ?? visible[0] ?? null;
  const entries = useMemo(() => (entriesQ.data ?? []).filter((e) => e.sheet_id === sheet?.id), [entriesQ.data, sheet?.id]);
  const { missingRates } = useMemo(() => summarizeWork(entries, rates), [entries, rates]);
  const close = () => setDialog(null);

  if (queries.some((q) => q.isLoading)) {
    return <div className="flex justify-center py-20"><Loader2 size={20} className="animate-spin text-muted-foreground" /></div>;
  }
  // Sin todos los datos el total saldría mal: mejor no mostrarlo
  if (!sheetsQ.data || !entriesQ.data || !ratesQ.data || !configQ.data) {
    return (
      <div className="py-20 text-center space-y-3">
        <p className="text-sm text-muted-foreground">No se pudieron cargar los datos</p>
        <Button size="sm" variant="outline" onClick={() => queries.forEach((q) => q.refetch())}>Reintentar</Button>
      </div>
    );
  }

  const unhide = () => sheet && saveSheet.mutateAsync({ id: sheet.id, hidden_at: null })
    .then(() => toast.success("Tabla visible")).catch(() => toast.error("No se pudo guardar"));
  // Siempre la tabla que se ve en el link, aunque se esté mirando otra: el total del mensaje debe coincidir con el del link
  const copyMessage = () => {
    const token = configQ.data.public_token;
    const shared = sheets.find((s) => s.id === publicId);
    if (!token || !shared) {
      toast.error(token ? "Elige la tabla visible en el link" : "Activa el link público");
      setDialog("share");
      return;
    }
    const s = summarizeWork(entriesQ.data.filter((e) => e.sheet_id === shared.id), rates);
    if (s.missingRates.length > 0) {
      toast.error(`Falta una tarifa en «${shared.name}»`);
      setDialog("rates");
      return;
    }
    navigator.clipboard.writeText(paymentMessage(publicUrl(token), s.total))
      .then(() => toast.success(`Copiado · «${shared.name}» · ${money(s.total)}`)).catch(() => toast.error("No se pudo copiar"));
  };
  const linkOn = !!configQ.data.public_token;
  const nextName = `Tabla ${sheets.length + 1}`;
  const publicMark = (s: WorkSheet) => s.id === publicId && configQ.data.public_token
    && <Eye size={13} className="text-primary" aria-label="Visible en el link" />;

  return (
    <div className="space-y-5 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="hidden lg:block text-xl font-semibold">Expandlogy</h1>
        <div className="flex w-full lg:w-auto items-center gap-2">
          <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={() => setDialog("rates")}><SlidersHorizontal size={14} /> Tarifas</Button>
          {sheet && <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={() => setDialog("share")} title={linkOn ? "Link activo" : "Link apagado"}>
            <Link2 size={14} /> Compartir
            <span role="img" aria-label={linkOn ? "Link activo" : "Link apagado"}
              className={cn("ml-0.5 h-2 w-2 rounded-full", linkOn ? "bg-emerald-500" : "bg-muted-foreground/40")} />
          </Button>}
          {sheet && <Button variant="outline" size="icon" className="h-9 w-9" onClick={copyMessage} aria-label="Copiar mensaje" title="Copiar mensaje"><Clipboard size={15} /></Button>}
        </div>
      </div>

      {/* ── Tablas, como las hojas de un Excel ── */}
      <div className="flex items-center gap-2 border-b">
        <div className="flex min-w-0 overflow-x-auto" role="tablist" aria-label="Tablas">
          {visible.map((s) => (
            <button key={s.id} type="button" role="tab" aria-selected={s.id === sheet?.id} onClick={() => setSelectedId(s.id)}
              className={cn("shrink-0 flex items-center gap-1.5 px-3 h-10 border-b-2 text-sm font-medium whitespace-nowrap transition-colors",
                s.id === sheet?.id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
              <span className="max-w-[11rem] sm:max-w-[18rem] truncate">{s.name}</span>
              {publicMark(s)}
            </button>
          ))}
        </div>
        <Button variant="ghost" size="sm" className="shrink-0 h-9 gap-1" onClick={() => setDialog("newSheet")} aria-label="Nueva tabla"><Plus size={14} /> <span className="hidden sm:inline">Nueva tabla</span></Button>
        {hidden.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className={cn("shrink-0 h-9 gap-1 ml-auto", !sheet?.hidden_at && "text-muted-foreground")}>
                Ocultos {hidden.length} <ChevronDown size={14} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
              {hidden.map((s) => (
                <DropdownMenuItem key={s.id} onSelect={() => setSelectedId(s.id)} className="gap-2">
                  <span className="max-w-[14rem] truncate">{s.name}</span>{publicMark(s)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {!sheet ? (
        <button type="button" onClick={() => setDialog("newSheet")}
          className="w-full rounded-2xl border bg-card px-5 py-16 text-center text-sm text-muted-foreground hover:text-foreground transition-colors">
          {sheets.length === 0 ? "Crea tu primera tabla" : "Crea una tabla"}
        </button>
      ) : (
        <>
          {missingRates.length > 0 && (
            <button type="button" onClick={() => setDialog("rates")}
              className="w-full rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex items-center gap-2 text-left text-sm font-medium">
              <AlertTriangle size={15} className="shrink-0 text-amber-600" />
              Falta la tarifa: {missingRates.map((g) => `${KIND_LABEL[g.kind].toLowerCase()} ${g.year}`).join(", ")}
            </button>
          )}

          <div className="grid gap-4 xl:gap-6 xl:grid-cols-[minmax(0,1fr)_19rem] xl:items-start">
            <WorkSummary entries={entries} rates={rates} className="xl:order-2 xl:sticky xl:top-0" />

            <section className="bg-card border rounded-2xl overflow-hidden pb-2">
              <div className="px-5 py-3 border-b flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <div className="flex items-center gap-1 min-w-0">
                  <h2 className="font-semibold [overflow-wrap:anywhere]">{sheet.name}</h2>
                  <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground" onClick={() => setDialog("editSheet")} aria-label="Editar tabla"><Pencil size={14} /></Button>
                </div>
                <div className="flex w-full sm:w-auto items-center justify-between gap-2">
                  {sheet.hidden_at ? (
                    <Button variant="outline" size="sm" className="h-9 gap-1.5" disabled={saveSheet.isPending} onClick={unhide}><ArchiveRestore size={14} /> Quitar de ocultos</Button>
                  ) : (
                    <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={() => setDialog("closeSheet")}><Archive size={14} /> Cerrar tabla</Button>
                  )}
                  <Button size="sm" className="h-9 gap-1.5" onClick={() => setDialog("new")}><Plus size={14} /> Agregar</Button>
                </div>
              </div>
              {entries.length > 0
                ? <WorkTable entries={entries} rates={rates} onSelect={(e) => setDialog(e)} />
                : <p className="px-5 py-12 text-center text-sm text-muted-foreground">Agrega el primer trabajo</p>}
            </section>
          </div>
        </>
      )}

      <Dialog open={dialog !== null} onOpenChange={(o) => { if (!o) close(); }}>
        {dialog === "rates" && <RatesDialog years={rateYears(entriesQ.data, rates)} rates={rates} onClose={close} />}
        {dialog === "newSheet" && <SheetDialog sheet={null} defaultName={nextName} onSaved={setSelectedId} onClose={close} />}
        {sheet && dialog === "editSheet" && <SheetDialog sheet={sheet} defaultName={sheet.name} onSaved={setSelectedId} onClose={close} />}
        {sheet && dialog === "share" && <ShareDialog config={configQ.data} sheets={sheets} currentId={sheet.id} onClose={close} />}
        {sheet && dialog === "closeSheet" && (
          <CloseSheetDialog sheet={sheet} defaultName={nextName} onClosed={setSelectedId} onClose={close} />
        )}
        {sheet && dialog === "new" && <EntryDialog entry={null} sheetId={sheet.id} rates={rates} onClose={close} />}
        {sheet && dialog !== null && typeof dialog === "object" && (
          <EntryDialog key={dialog.id} entry={dialog} sheetId={dialog.sheet_id} rates={rates} onClose={close} />
        )}
      </Dialog>
    </div>
  );
};

export default CrmExpandlogy;
