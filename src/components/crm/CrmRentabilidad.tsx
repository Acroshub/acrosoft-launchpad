// Calculadora de rentabilidad (solo superadmin en su cuenta principal).
// Costos operativos fijos (mensuales o anuales) + las ventas del registro de Ventas con el
// margen real de cada una (después de comisiones, etc.) → cuánto queda de beneficio cada mes.
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Loader2, Plus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { CURRENCIES, formatAmount } from "@/lib/currencies";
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

const CURRENCY_KEY = "crm_profit_currency";
const MINI_LABEL = "md:hidden text-[10px] font-semibold uppercase tracking-wide text-muted-foreground";
const HEAD = "hidden md:grid px-5 py-2 border-b text-[10px] font-semibold uppercase tracking-wide text-muted-foreground gap-2";
const SALE_COLS = "md:grid-cols-[minmax(0,1fr)_6.5rem_9.5rem_minmax(0,11rem)_6.5rem_2rem]";
// Los costos tienen más columnas: la tabla aparece desde lg, debajo va en tarjetas
const COST_HEAD = "hidden lg:grid px-5 py-2 border-b text-[10px] font-semibold uppercase tracking-wide text-muted-foreground gap-2";
const COST_COLS = "lg:grid-cols-[minmax(0,1fr)_6rem_4.5rem_6.5rem_8.5rem_8.5rem_6rem_2rem]";
const COST_LABEL = "lg:hidden text-[10px] font-semibold uppercase tracking-wide text-muted-foreground";

/** <input type="month"> usa "YYYY-MM"; la base guarda "YYYY-MM-01". */
const toMonthInput = (key: string | null) => (key ? key.slice(0, 7) : "");
const fromMonthInput = (v: string) => (/^\d{4}-\d{2}$/.test(v) ? `${v}-01` : null);

/** Input que guarda al salir (o con Enter), no en cada tecla. */
const CellInput = ({ value, onCommit, numeric, className, ...props }: {
  value: string | number;
  onCommit: (v: string) => void;
  numeric?: boolean;
} & Omit<React.ComponentProps<typeof Input>, "value" | "onChange">) => {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setText(String(value)); }, [value, focused]);
  const commit = () => {
    setFocused(false);
    const v = numeric ? String(Math.max(0, Number(text.replace(",", ".")) || 0)) : text.trim();
    if (v !== String(value)) onCommit(v);
    else setText(String(value));
  };
  return (
    <Input
      {...props}
      value={text}
      inputMode={numeric ? "decimal" : undefined}
      onFocus={(e) => { setFocused(true); if (numeric) e.currentTarget.select(); }}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      className={cn("h-9", numeric && "tabular-nums text-right", className)}
    />
  );
};

const Segmented = <T extends string>({ value, options, onChange, className }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; className?: string;
}) => (
  <div className={cn("inline-flex rounded-lg bg-secondary p-0.5", className)}>
    {options.map((o) => (
      <button key={o.value} type="button" onClick={() => onChange(o.value)}
        className={cn("px-2.5 h-8 rounded-md text-xs font-semibold transition-colors",
          value === o.value ? "bg-card shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground")}>
        {o.label}
      </button>
    ))}
  </div>
);

const Metric = ({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "good" | "bad" }) => (
  <div className="bg-card border rounded-2xl p-4">
    <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
    <p className={cn("mt-1 text-xl font-bold tabular-nums",
      tone === "good" && "text-emerald-600 dark:text-emerald-400", tone === "bad" && "text-destructive")}>{value}</p>
    {hint && <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p>}
  </div>
);

const RowButton = ({ onClick, label, icon: Icon, danger }: {
  onClick: () => void; label: string; icon: React.ElementType; danger?: boolean;
}) => (
  <button type="button" onClick={onClick} aria-label={label} title={label}
    className={cn("h-9 w-8 flex items-center justify-center rounded-lg text-muted-foreground/60 transition-colors justify-self-end",
      danger ? "hover:text-destructive hover:bg-destructive/10" : "hover:text-foreground hover:bg-secondary")}>
    <Icon size={14} />
  </button>
);

const nextPosition = (rows: { position: number }[]) => rows.reduce((m, r) => Math.max(m, r.position), 0) + 10;

interface SaleLine { raw: CrmSale; calc: ProfitSale; adjusted: boolean; note: string }

const CrmRentabilidad = ({ onNavigate }: { onNavigate?: (view: View) => void }) => {
  const [currency, setCurrencyState] = useState(() => localStorage.getItem(CURRENCY_KEY) ?? "USD");
  const setCurrency = (c: string) => { setCurrencyState(c); localStorage.setItem(CURRENCY_KEY, c); };
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const thisMonth = monthKey(new Date());

  const { data: allCosts = [], isLoading: loadingCosts } = useOperatingCosts();
  const { data: allSales = [], isLoading: loadingSales } = useSales();
  const { data: margins = [] } = useSaleMargins();
  const costM = useOperatingCostMutations();
  const saveMargin = useSaveSaleMargin();
  const resetMargin = useResetSaleMargin();

  const costs = useMemo(() => allCosts.filter((c) => c.currency === currency), [allCosts, currency]);
  // Solo restan los costos vigentes en el mes que se mira
  const activeCosts = useMemo(() => costs.filter((c) => costActiveIn(c, month)), [costs, month]);

  // Ventas del registro en ese mes, cada una con su margen (o el 100 % si no se ajustó)
  const sales = useMemo((): SaleLine[] => {
    const byId = new Map(margins.map((m) => [m.sale_id, m]));
    return salesOfMonth(allSales, month, currency)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((s) => {
        const m = byId.get(s.id);
        return {
          raw: s, adjusted: !!m, note: m?.note ?? "",
          calc: { id: s.id, amount: Number(s.amount), ...(m ? { margin_type: m.margin_type, margin: m.margin } : DEFAULT_MARGIN) },
        };
      });
  }, [allSales, margins, month, currency]);

  const summary = useMemo(() => summarize(activeCosts, sales.map((s) => s.calc)), [activeCosts, sales]);
  const money = (v: number) => formatAmount(v, currency);
  const symbol = CURRENCIES.find((c) => c.code === currency)?.symbol ?? "$";
  const unadjusted = sales.filter((s) => !s.adjusted).length;

  const fail = (what: string) => () => toast.error(`No se pudo ${what}`);

  // ── Margen de una venta ──
  const setMargin = (sale: SaleLine, patch: { margin_type?: MarginType; margin?: number; note?: string }) => {
    let { margin_type, margin } = sale.calc;
    if (patch.margin_type && patch.margin_type !== margin_type) {
      // Al cambiar entre % y dinero se mantiene lo que queda de la venta
      const profit = saleProfit(sale.calc);
      margin = patch.margin_type === "amount"
        ? Math.round(profit * 100) / 100
        : sale.calc.amount > 0 ? Math.round((profit / sale.calc.amount) * 10000) / 100 : 100;
      margin_type = patch.margin_type;
    }
    if (patch.margin !== undefined) margin = margin_type === "pct" ? Math.min(100, patch.margin) : patch.margin;
    saveMargin.mutateAsync({ sale_id: sale.raw.id, margin_type, margin, note: patch.note ?? sale.note })
      .catch(fail("guardar el margen"));
  };

  // ── Costos ──
  const addCost = () => {
    const row: OperatingCostRow = {
      id: crypto.randomUUID(), created_at: new Date().toISOString(), name: "", unit_cost: 0, units: 1,
      frequency: "monthly", currency, position: nextPosition(allCosts), start_month: month, end_month: null,
    };
    costM.create.mutateAsync(row).catch(fail("agregar el costo"));
  };
  const patchCost = (id: string, patch: Partial<OperatingCostRow>) =>
    costM.update.mutateAsync({ id, ...patch }).catch(fail("guardar el costo"));
  const setCostMonths = (c: OperatingCostRow, which: "start_month" | "end_month", value: string) => {
    const key = fromMonthInput(value);
    if (which === "start_month" && !key) return; // el inicio es obligatorio
    const start = which === "start_month" ? key! : c.start_month;
    const end = which === "end_month" ? key : c.end_month;
    if (end && end < start) { toast.error("El mes final no puede ser anterior al inicial"); return; }
    patchCost(c.id, { [which]: key });
  };

  const net = summary.netProfit;
  const breakEvenText = summary.breakEvenRevenue !== null
    ? `Para cubrir tus costos necesitas vender al menos ${money(summary.breakEvenRevenue)} al mes con tu margen promedio de ${summary.avgMarginPct}%.`
    : sales.length === 0
      ? "Todavía no hay ventas registradas este mes."
      : "Pon cuánto te queda de cada venta para calcular el beneficio.";

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Rentabilidad</h1>
          <p className="text-sm text-muted-foreground">Lo que te queda de tus ventas, menos lo que cuesta operar al mes.</p>
        </div>
        <Segmented value={currency} onChange={setCurrency}
          options={CURRENCIES.map((c) => ({ value: c.code, label: `${c.flag} ${c.code}` }))} />
      </div>

      {/* ── Mes ── */}
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" className="h-9 w-9" aria-label="Mes anterior" onClick={() => setMonth(shiftMonth(month, -1))}>
          <ChevronLeft size={16} />
        </Button>
        <p className="min-w-[10rem] text-center text-sm font-semibold capitalize">{monthLabel(month)}</p>
        <Button variant="outline" size="icon" className="h-9 w-9" aria-label="Mes siguiente" onClick={() => setMonth(shiftMonth(month, 1))}>
          <ChevronRight size={16} />
        </Button>
        {month !== thisMonth && (
          <button type="button" onClick={() => setMonth(thisMonth)} className="text-xs font-medium text-muted-foreground hover:text-foreground ml-1">
            Volver a este mes
          </button>
        )}
      </div>

      {/* ── Resultado ── */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Metric label="Ventas del mes" value={money(summary.revenue)} hint={`${sales.length} ${sales.length === 1 ? "venta" : "ventas"}`} />
          <Metric label="Beneficio de las ventas" value={money(summary.grossProfit)}
            hint={summary.avgMarginPct !== null ? `Margen promedio ${summary.avgMarginPct}%` : undefined} />
          <Metric label="Costos operativos" value={money(summary.operatingCosts)} hint="Al mes" />
          <Metric label="Beneficio neto" value={money(net)} tone={net > 0 ? "good" : net < 0 ? "bad" : undefined}
            hint={summary.netMarginPct !== null ? `Margen neto ${summary.netMarginPct}%` : undefined} />
        </div>
        <p className="text-xs text-muted-foreground">{breakEvenText}</p>
      </div>

      {/* ── Ventas del mes (del registro de Ventas) ── */}
      <section className="bg-card border rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Ventas del mes</h2>
            <p className="text-xs text-muted-foreground">
              Salen de Ventas. Ajusta cuánto te queda de cada una después de comisiones y otros gastos.
              {unadjusted > 0 && ` Las que no ajustes cuentan al 100 %.`}
            </p>
          </div>
          {onNavigate && (
            <Button size="sm" variant="outline" className="gap-1.5 shrink-0" onClick={() => onNavigate("ventas")}>
              Ir a Ventas <ArrowRight size={14} />
            </Button>
          )}
        </div>
        <div className={cn(HEAD, SALE_COLS)}>
          <span>Venta</span><span className="text-right">Monto</span><span>Te queda</span>
          <span>Comisiones / nota</span><span className="text-right">Beneficio</span><span />
        </div>
        {loadingSales ? (
          <div className="flex justify-center py-8"><Loader2 size={18} className="animate-spin text-muted-foreground" /></div>
        ) : sales.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">
            No hay ventas confirmadas en {currency} en {monthLabel(month)}.
          </p>
        ) : (
          <div className="divide-y">
            {sales.map((s) => {
              const what = s.raw.course_name ?? s.raw.product_name ?? s.raw.service_name;
              const day = new Date(s.raw.created_at).toLocaleDateString("es", { day: "numeric", month: "short" });
              return (
                <div key={s.raw.id} className={cn("px-5 py-3 grid grid-cols-2 gap-2 items-center", SALE_COLS)}>
                  <div className="col-span-2 md:col-span-1 min-w-0">
                    <p className="text-sm font-medium truncate">{s.raw.contact_name ?? "Sin cliente"}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {day}{what ? ` · ${what}` : ""}
                      {!s.adjusted && <span className="text-amber-600 dark:text-amber-400"> · sin ajustar</span>}
                    </p>
                  </div>
                  <p className="text-sm tabular-nums md:text-right">
                    <span className={cn(MINI_LABEL, "block")}>Monto</span>{money(s.calc.amount)}
                  </p>
                  <div className="space-y-1"><span className={MINI_LABEL}>Te queda</span>
                    <div className="flex gap-1.5">
                      <CellInput numeric value={s.calc.margin} aria-label="Te queda" className="min-w-0"
                        onCommit={(v) => setMargin(s, { margin: Number(v) })} />
                      <Segmented<MarginType> value={s.calc.margin_type} onChange={(t) => setMargin(s, { margin_type: t })}
                        options={[{ value: "pct", label: "%" }, { value: "amount", label: symbol }]} />
                    </div>
                  </div>
                  <label className="space-y-1 col-span-2 md:col-span-1"><span className={MINI_LABEL}>Comisiones / nota</span>
                    <CellInput value={s.note} placeholder="Ej. comisión 10 %" aria-label="Comisiones o nota"
                      onCommit={(v) => setMargin(s, { note: v })} />
                  </label>
                  <p className="text-sm font-semibold tabular-nums md:text-right">
                    <span className={cn(MINI_LABEL, "block")}>Beneficio</span>{money(saleProfit(s.calc))}
                  </p>
                  {s.adjusted ? (
                    <RowButton icon={RotateCcw} label="Volver al 100 %"
                      onClick={() => resetMargin.mutateAsync(s.raw.id).catch(fail("quitar el ajuste"))} />
                  ) : <span className="hidden md:block" />}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ── Costos operativos ── */}
      <section className="bg-card border rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Costos operativos</h2>
            <p className="text-xs text-muted-foreground">
              Se anotan una sola vez y cuentan cada mes desde el mes indicado (y hasta el final, si lo pones). Los anuales se dividen entre 12.
            </p>
          </div>
          <Button size="sm" variant="outline" className="gap-1.5 shrink-0" onClick={addCost}><Plus size={14} /> Costo</Button>
        </div>
        <div className={cn(COST_HEAD, COST_COLS)}>
          <span>Nombre</span><span className="text-right">Costo unitario</span><span className="text-right">Unidades</span>
          <span>Frecuencia</span><span>Desde</span><span>Hasta</span><span className="text-right">Al mes</span><span />
        </div>
        {loadingCosts ? (
          <div className="flex justify-center py-8"><Loader2 size={18} className="animate-spin text-muted-foreground" /></div>
        ) : costs.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">Agrega lo que gastas en herramientas, sueldos, publicidad, oficina…</p>
        ) : (
          <div className="divide-y">
            {costs.map((c) => {
              const active = costActiveIn(c, month);
              return (
                <div key={c.id} className={cn("px-5 py-3 grid grid-cols-2 gap-2 items-center", COST_COLS, !active && "bg-secondary/20")}>
                  <div className="col-span-2 lg:col-span-1 min-w-0">
                    <CellInput value={c.name} placeholder="Ej. Licencias de Google Workspace" aria-label="Nombre del costo"
                      onCommit={(v) => patchCost(c.id, { name: v })} autoFocus={!c.name && c.unit_cost === 0}
                      className={cn(!active && "text-muted-foreground")} />
                    {!active && (
                      <p className="mt-1 text-[11px] text-muted-foreground">No cuenta en {monthLabel(month)}.</p>
                    )}
                  </div>
                  <label className="space-y-1"><span className={COST_LABEL}>Costo unitario</span>
                    <CellInput numeric value={c.unit_cost} aria-label="Costo unitario" onCommit={(v) => patchCost(c.id, { unit_cost: Number(v) })} />
                  </label>
                  <label className="space-y-1"><span className={COST_LABEL}>Unidades</span>
                    <CellInput numeric value={c.units} aria-label="Unidades" onCommit={(v) => patchCost(c.id, { units: Number(v) })} />
                  </label>
                  <div className="space-y-1"><span className={COST_LABEL}>Frecuencia</span>
                    <Select value={c.frequency} onValueChange={(f) => patchCost(c.id, { frequency: f as CostFrequency })}>
                      <SelectTrigger className="h-9" aria-label="Frecuencia"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="monthly">Mensual</SelectItem>
                        <SelectItem value="annual">Anual</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <label className="space-y-1"><span className={COST_LABEL}>Desde</span>
                    <Input type="month" className="h-9" aria-label="Desde" required value={toMonthInput(c.start_month)}
                      onChange={(e) => setCostMonths(c, "start_month", e.target.value)} />
                  </label>
                  <label className="space-y-1"><span className={COST_LABEL}>Hasta (opcional)</span>
                    <Input type="month" className="h-9" aria-label="Hasta" value={toMonthInput(c.end_month)}
                      min={toMonthInput(c.start_month)} onChange={(e) => setCostMonths(c, "end_month", e.target.value)} />
                  </label>
                  <div className="flex items-end lg:items-center justify-between lg:justify-end gap-2">
                    <p className={cn("text-sm font-semibold tabular-nums lg:text-right", !active && "text-muted-foreground line-through")}>
                      <span className={cn(COST_LABEL, "block no-underline")}>Al mes</span>{money(monthlyCost(c))}
                    </p>
                    <span className="lg:hidden">
                      <RowButton danger icon={Trash2} label="Eliminar costo" onClick={() => costM.remove.mutateAsync(c.id).catch(fail("eliminar el costo"))} />
                    </span>
                  </div>
                  <span className="hidden lg:block">
                    <RowButton danger icon={Trash2} label="Eliminar costo" onClick={() => costM.remove.mutateAsync(c.id).catch(fail("eliminar el costo"))} />
                  </span>
                </div>
              );
            })}
            <div className="px-5 py-3 flex items-center justify-between bg-secondary/30">
              <span className="text-xs font-semibold text-muted-foreground">Total en {monthLabel(month)}</span>
              <span className="text-sm font-bold tabular-nums">{money(summary.operatingCosts)}</span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

export default CrmRentabilidad;
