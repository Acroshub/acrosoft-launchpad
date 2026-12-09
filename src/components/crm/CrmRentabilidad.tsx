// Calculadora de rentabilidad (solo superadmin en su cuenta principal).
// Las ventas del mes salen del registro de Ventas, cada una con lo que realmente queda
// (después de comisiones); menos los costos operativos vigentes ese mes = beneficio neto.
// Las filas solo muestran: se edita en un diálogo con «Guardar».
import { useMemo, useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Loader2, MessageSquareText, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { formatAmount } from "@/lib/currencies";
import { useSales } from "@/hooks/useCrmData";
import {
  useOperatingCostMutations, useOperatingCosts, useResetSaleMargin, useSaleMargins, useSaveSaleMargin,
  type OperatingCostRow,
} from "@/hooks/useProfitability";
import {
  DEFAULT_MARGIN, costActiveIn, monthKey, monthLabel, monthlyCost, saleProfit, salesOfMonth, shiftMonth, summarize,
  type CostFrequency, type MarginType, type ProfitSale,
} from "@/lib/profitability";
import type { CrmSale } from "@/lib/supabase";
import type { View } from "@/pages/Crm";

// Todo en dólares: costos nuevos en USD y solo cuentan las ventas en USD
const CURRENCY = "USD";
const money = (v: number) => formatAmount(v, CURRENCY);

/** <input type="month"> usa "YYYY-MM"; la base guarda "YYYY-MM-01". */
const toMonthInput = (key: string | null) => (key ? key.slice(0, 7) : "");
const fromMonthInput = (v: string) => (/^\d{4}-\d{2}$/.test(v) ? `${v}-01` : null);
const shortMonth = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("es", { month: "short", year: "numeric" }).replace(".", "");
};
const parseNum = (v: string) => Math.max(0, Number(v.replace(",", ".")) || 0);
const fmtNum = (v: number) => String(Math.round(v * 100) / 100);

// ─── Piezas ───────────────────────────────────────────────────────────────────

const Segmented = <T extends string>({ value, options, onChange, className }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; className?: string;
}) => (
  <div className={cn("inline-flex rounded-lg bg-secondary p-0.5", className)} role="radiogroup">
    {options.map((o) => (
      <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
        className={cn("flex-1 px-3 h-8 rounded-md text-xs font-semibold transition-colors",
          value === o.value ? "bg-card shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground")}>
        {o.label}
      </button>
    ))}
  </div>
);

const Metric = ({ label, value, hint, tone, strong }: {
  label: string; value: string; hint?: string; tone?: "good" | "bad"; strong?: boolean;
}) => (
  <div className={cn("rounded-2xl border p-4", strong ? "bg-foreground/[0.03]" : "bg-card")}>
    <p className="text-xs text-muted-foreground">{label}</p>
    <p className={cn("mt-1 font-bold tabular-nums tracking-tight", strong ? "text-2xl" : "text-xl",
      tone === "good" && "text-emerald-600 dark:text-emerald-400", tone === "bad" && "text-destructive")}>{value}</p>
    {hint && <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">{hint}</p>}
  </div>
);

const Field = ({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) => (
  <label className={cn("block space-y-1.5", className)}>
    <span className="text-xs font-medium text-muted-foreground">{label}</span>
    {children}
  </label>
);

const SectionHeader = ({ title, count, action }: { title: string; count?: number; action?: React.ReactNode }) => (
  <div className="px-5 h-14 border-b flex items-center justify-between gap-3">
    <h2 className="text-sm font-semibold flex items-center gap-2">
      {title}
      {!!count && <span className="text-xs font-medium text-muted-foreground tabular-nums">{count}</span>}
    </h2>
    {action}
  </div>
);

// ─── Diálogo: lo que queda de una venta ───────────────────────────────────────

interface SaleLine { raw: CrmSale; calc: ProfitSale; adjusted: boolean; note: string }

const SaleDialog = ({ sale, onClose }: { sale: SaleLine; onClose: () => void }) => {
  const save = useSaveSaleMargin();
  const reset = useResetSaleMargin();
  const [type, setType] = useState<MarginType>(sale.calc.margin_type);
  const [value, setValue] = useState(fmtNum(sale.calc.margin));
  const [note, setNote] = useState(sale.note);

  const amount = sale.calc.amount;
  const margin = type === "pct" ? Math.min(100, parseNum(value)) : parseNum(value);
  const keeps = saleProfit({ amount, margin_type: type, margin });

  // Al cambiar entre % y dinero se mantiene lo que queda
  const switchType = (t: MarginType) => {
    if (t === type) return;
    setValue(fmtNum(t === "amount" ? keeps : amount > 0 ? (keeps / amount) * 100 : 100));
    setType(t);
  };

  const handleSave = () => {
    save.mutateAsync({ sale_id: sale.raw.id, margin_type: type, margin, note: note.trim() })
      .then(() => toast.success("Guardado"))
      .catch(() => toast.error("No se pudo guardar"));
    onClose();
  };
  const handleReset = () => {
    reset.mutateAsync(sale.raw.id).catch(() => toast.error("No se pudo restablecer"));
    onClose();
  };

  return (
    <DialogContent className="sm:max-w-sm">
      <DialogHeader>
        <DialogTitle className="truncate">{sale.raw.contact_name ?? "Venta"}</DialogTitle>
        <DialogDescription className="tabular-nums">{money(amount)}</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <Field label="Te queda">
          <div className="flex gap-2">
            <Input autoFocus inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)}
              onFocus={(e) => e.currentTarget.select()} onKeyDown={(e) => { if (e.key === "Enter") handleSave(); }}
              className="tabular-nums" aria-label="Te queda" />
            <Segmented<MarginType> value={type} onChange={switchType} className="shrink-0 h-10 items-center"
              options={[{ value: "pct", label: "%" }, { value: "amount", label: "$" }]} />
          </div>
        </Field>
        <div className="rounded-xl bg-secondary/50 px-4 py-3 flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Beneficio</span>
          <span className="font-semibold tabular-nums">{money(keeps)}</span>
        </div>
        <Field label="Nota">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Comisión, impuestos…" maxLength={120} />
        </Field>
      </div>
      <DialogFooter className="gap-2 sm:justify-between">
        {sale.adjusted
          ? <Button variant="ghost" onClick={handleReset} className="text-muted-foreground">Volver al 100 %</Button>
          : <span />}
        <Button onClick={handleSave}>Guardar</Button>
      </DialogFooter>
    </DialogContent>
  );
};

// ─── Diálogo: costo operativo ─────────────────────────────────────────────────

type CostDraft = Pick<OperatingCostRow, "name" | "frequency" | "start_month" | "end_month"> & { unit_cost: string; units: string };

const CostDialog = ({ cost, defaults, onClose }: {
  /** null = nuevo */
  cost: OperatingCostRow | null;
  /** month = el mes que se está mirando */
  defaults: { start_month: string; position: number; month: string };
  onClose: () => void;
}) => {
  const m = useOperatingCostMutations();
  const [d, setD] = useState<CostDraft>(() => ({
    name: cost?.name ?? "",
    unit_cost: cost ? fmtNum(cost.unit_cost) : "",
    units: cost ? fmtNum(cost.units) : "1",
    frequency: cost?.frequency ?? "monthly",
    start_month: cost?.start_month ?? defaults.start_month,
    end_month: cost?.end_month ?? null,
  }));
  const [hasEnd, setHasEnd] = useState(!!cost?.end_month);
  const set = (patch: Partial<CostDraft>) => setD((p) => ({ ...p, ...patch }));

  const perMonth = monthlyCost({ unit_cost: parseNum(d.unit_cost), units: parseNum(d.units), frequency: d.frequency });
  const endMonth = hasEnd ? d.end_month : null;
  const endBeforeStart = !!endMonth && endMonth < d.start_month;
  const canSave = d.name.trim() !== "" && parseNum(d.unit_cost) > 0 && !endBeforeStart && (!hasEnd || !!endMonth);

  const handleSave = () => {
    if (!canSave) return;
    const values = {
      name: d.name.trim(), unit_cost: parseNum(d.unit_cost), units: parseNum(d.units) || 1,
      frequency: d.frequency, start_month: d.start_month, end_month: endMonth,
    };
    const op = cost
      ? m.update.mutateAsync({ id: cost.id, ...values })
      : m.create.mutateAsync({
        id: crypto.randomUUID(), created_at: new Date().toISOString(),
        currency: CURRENCY, position: defaults.position, ...values,
      });
    // Si no cuenta en el mes que se mira, deja de verse: el aviso dice cuándo cuenta
    const hidden = !costActiveIn(values, defaults.month);
    const when = values.start_month > defaults.month ? `Cuenta desde ${shortMonth(values.start_month)}` : "No cuenta este mes";
    op.then(() => toast.success(hidden ? `Guardado · ${when}` : "Guardado")).catch(() => toast.error("No se pudo guardar"));
    onClose();
  };
  const handleDelete = () => {
    if (!cost) return;
    m.remove.mutateAsync(cost.id).catch(() => toast.error("No se pudo eliminar"));
    onClose();
  };

  return (
    <DialogContent className="sm:max-w-sm" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>{cost ? "Editar costo" : "Nuevo costo"}</DialogTitle></DialogHeader>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); handleSave(); }}>
        <Field label="Nombre">
          <Input autoFocus value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="Google Workspace" maxLength={80} />
        </Field>
        <div className="grid grid-cols-[1fr_6rem] gap-3">
          <Field label="Costo ($)">
            <Input inputMode="decimal" value={d.unit_cost} onChange={(e) => set({ unit_cost: e.target.value })}
              placeholder="0" className="tabular-nums" aria-label="Costo" />
          </Field>
          <Field label="Unidades">
            <Input inputMode="decimal" value={d.units} onChange={(e) => set({ units: e.target.value })} className="tabular-nums" />
          </Field>
        </div>
        <Segmented<CostFrequency> value={d.frequency} onChange={(f) => set({ frequency: f })} className="w-full"
          options={[{ value: "monthly", label: "Mensual" }, { value: "annual", label: "Anual" }]} />
        <div className="rounded-xl bg-secondary/50 px-4 py-3 flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Al mes</span>
          <span className="font-semibold tabular-nums">{money(perMonth)}</span>
        </div>
        <div className="grid grid-cols-2 gap-3 items-start">
          <Field label="Empieza">
            <Input type="month" value={toMonthInput(d.start_month)} aria-label="Empieza"
              onChange={(e) => { const k = fromMonthInput(e.target.value); if (k) set({ start_month: k }); }} />
          </Field>
          <div className="space-y-1.5">
            <label className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              Termina
              <Switch checked={hasEnd} aria-label="Tiene fecha de fin"
                onCheckedChange={(on) => { setHasEnd(on); if (on && !d.end_month) set({ end_month: d.start_month }); }} />
            </label>
            {hasEnd ? (
              <Input type="month" value={toMonthInput(d.end_month)} min={toMonthInput(d.start_month)} aria-label="Termina"
                onChange={(e) => set({ end_month: fromMonthInput(e.target.value) })}
                className={cn(endBeforeStart && "border-destructive")} />
            ) : (
              <p className="h-10 flex items-center text-sm text-muted-foreground">Sin fin</p>
            )}
          </div>
        </div>
        <button type="submit" hidden />
      </form>
      <DialogFooter className="gap-2 sm:justify-between">
        {cost
          ? <Button variant="ghost" onClick={handleDelete} className="text-destructive hover:text-destructive">Eliminar</Button>
          : <span />}
        <Button onClick={handleSave} disabled={!canSave}>Guardar</Button>
      </DialogFooter>
    </DialogContent>
  );
};

// ─── Pantalla ─────────────────────────────────────────────────────────────────

const CrmRentabilidad = ({ onNavigate }: { onNavigate?: (view: View) => void }) => {
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const thisMonth = monthKey(new Date());

  const { data: allCosts = [], isLoading: loadingCosts } = useOperatingCosts();
  const { data: allSales = [], isLoading: loadingSales } = useSales();
  const { data: margins = [] } = useSaleMargins();

  const [editSale, setEditSale] = useState<SaleLine | null>(null);
  const [editCost, setEditCost] = useState<OperatingCostRow | "new" | null>(null);

  // Solo los costos vigentes en el mes que se mira; los demás no se muestran
  const costs = useMemo(() => allCosts.filter((c) => costActiveIn(c, month)), [allCosts, month]);

  // Ventas del registro en ese mes, cada una con lo que queda (100 % si no se ajustó)
  const sales = useMemo((): SaleLine[] => {
    const byId = new Map(margins.map((m) => [m.sale_id, m]));
    return salesOfMonth(allSales, month, CURRENCY)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((s) => {
        const m = byId.get(s.id);
        return {
          raw: s, adjusted: !!m, note: m?.note ?? "",
          calc: { id: s.id, amount: Number(s.amount), ...(m ? { margin_type: m.margin_type, margin: m.margin } : DEFAULT_MARGIN) },
        };
      });
  }, [allSales, margins, month]);

  const summary = useMemo(() => summarize(costs, sales.map((s) => s.calc)), [costs, sales]);
  const net = summary.netProfit;

  return (
    <div className="space-y-5 max-w-5xl">
      {/* ── Encabezado: título, mes y moneda ── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Rentabilidad</h1>
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-xl border bg-card">
            <Button variant="ghost" size="icon" className="h-9 w-9 rounded-l-xl rounded-r-none" aria-label="Mes anterior"
              onClick={() => setMonth(shiftMonth(month, -1))}>
              <ChevronLeft size={16} />
            </Button>
            <button type="button" onClick={() => setMonth(thisMonth)} title="Ir a este mes"
              className="min-w-[8.5rem] h-9 px-2 text-sm font-semibold capitalize">
              {monthLabel(month)}
            </button>
            <Button variant="ghost" size="icon" className="h-9 w-9 rounded-r-xl rounded-l-none" aria-label="Mes siguiente"
              onClick={() => setMonth(shiftMonth(month, 1))}>
              <ChevronRight size={16} />
            </Button>
          </div>
        </div>
      </div>

      {/* ── Resultado ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Metric label="Ventas" value={money(summary.revenue)} />
        <Metric label="Te queda" value={money(summary.grossProfit)}
          hint={summary.avgMarginPct !== null ? `${summary.avgMarginPct} %` : undefined} />
        <Metric label="Costos" value={`−${money(summary.operatingCosts)}`}
          hint={summary.breakEvenRevenue !== null ? `Cubres con ${money(summary.breakEvenRevenue)} en ventas` : undefined} />
        <Metric strong label="Beneficio neto" value={money(net)} tone={net > 0 ? "good" : net < 0 ? "bad" : undefined}
          hint={summary.netMarginPct !== null ? `${summary.netMarginPct} %` : undefined} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        {/* ── Ventas del mes ── */}
        <section className="bg-card border rounded-2xl overflow-hidden">
          <SectionHeader title="Ventas" count={sales.length} action={onNavigate && (
            <Button size="sm" variant="ghost" className="gap-1 text-muted-foreground" onClick={() => onNavigate("ventas")}>
              Registro <ArrowUpRight size={14} />
            </Button>
          )} />
          {loadingSales ? (
            <div className="flex justify-center py-10"><Loader2 size={18} className="animate-spin text-muted-foreground" /></div>
          ) : sales.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted-foreground">Sin ventas este mes</p>
          ) : (
            <ul className="divide-y">
              {sales.map((s) => {
                const what = s.raw.course_name ?? s.raw.product_name ?? s.raw.service_name;
                const day = new Date(s.raw.created_at).toLocaleDateString("es", { day: "numeric", month: "short" }).replace(".", "");
                const pct = s.calc.amount > 0 ? Math.round((saleProfit(s.calc) / s.calc.amount) * 100) : 100;
                return (
                  <li key={s.raw.id}>
                    <button type="button" onClick={() => setEditSale(s)}
                      className="w-full px-5 py-3 flex items-center gap-3 text-left hover:bg-secondary/40 transition-colors">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{s.raw.contact_name ?? "Sin cliente"}</p>
                        <p className="text-xs text-muted-foreground truncate">{day}{what ? ` · ${what}` : ""}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-semibold tabular-nums">{money(saleProfit(s.calc))}</p>
                        <p className="text-[11px] text-muted-foreground tabular-nums flex items-center justify-end gap-1">
                          {s.note && <MessageSquareText size={11} aria-label={s.note} />}
                          <span className={cn(s.adjusted ? "text-foreground/70" : "text-muted-foreground/60")}>{pct} %</span>
                          <span>de {money(s.calc.amount)}</span>
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* ── Costos operativos ── */}
        <section className="bg-card border rounded-2xl overflow-hidden">
          <SectionHeader title="Costos" count={costs.length} action={
            <Button size="sm" className="h-8 gap-1 rounded-lg" onClick={() => setEditCost("new")}>
              <Plus size={14} /> Agregar
            </Button>
          } />
          {loadingCosts ? (
            <div className="flex justify-center py-10"><Loader2 size={18} className="animate-spin text-muted-foreground" /></div>
          ) : costs.length === 0 ? (
            <button type="button" onClick={() => setEditCost("new")}
              className="w-full px-5 py-10 text-center text-sm text-muted-foreground hover:text-foreground transition-colors">
              Agrega tu primer costo
            </button>
          ) : (
            <ul className="divide-y">
              {costs.map((c) => {
                return (
                  <li key={c.id}>
                    <button type="button" onClick={() => setEditCost(c)}
                      className="w-full px-5 py-3 flex items-center gap-3 text-left hover:bg-secondary/40 transition-colors">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{c.name || "Sin nombre"}</p>
                        <p className="text-xs text-muted-foreground truncate tabular-nums">
                          {c.units !== 1 && `${fmtNum(c.units)} × `}{money(c.unit_cost)}
                          {c.frequency === "annual" ? " al año" : " al mes"}
                          {c.end_month && ` · hasta ${shortMonth(c.end_month)}`}
                        </p>
                      </div>
                      <p className="text-sm font-semibold tabular-nums shrink-0">
                        {money(monthlyCost(c))}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <Dialog open={!!editSale} onOpenChange={(o) => { if (!o) setEditSale(null); }}>
        {editSale && <SaleDialog key={editSale.raw.id} sale={editSale} onClose={() => setEditSale(null)} />}
      </Dialog>
      <Dialog open={!!editCost} onOpenChange={(o) => { if (!o) setEditCost(null); }}>
        {editCost && (
          <CostDialog
            key={editCost === "new" ? "new" : editCost.id}
            cost={editCost === "new" ? null : editCost}
            defaults={{ month, start_month: month, position: allCosts.reduce((mx, r) => Math.max(mx, r.position), 0) + 10 }}
            onClose={() => setEditCost(null)}
          />
        )}
      </Dialog>
    </div>
  );
};

export default CrmRentabilidad;
