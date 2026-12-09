// Cuánto queda realmente de una venta (después de comisiones, impuestos…). Se edita desde
// Ventas; Rentabilidad solo lo lee. Sin margen guardado, la venta cuenta al 100 %.
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { formatAmount, getCurrencySymbol } from "@/lib/currencies";
import { DEFAULT_MARGIN, fmtNum, parseNum, saleProfit, type MarginType } from "@/lib/profitability";
import { useResetSaleMargin, useSaveSaleMargin, type SaleMargin } from "@/hooks/useProfitability";
import type { CrmSale } from "@/lib/supabase";

export const Segmented = <T extends string>({ value, options, onChange, className }: {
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

export const Field = ({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) => (
  <label className={cn("block space-y-1.5", className)}>
    <span className="text-xs font-medium text-muted-foreground">{label}</span>
    {children}
  </label>
);

/** Va dentro de un <Dialog>. */
const SaleMarginDialog = ({ sale, margin, onClose }: {
  sale: CrmSale;
  /** El guardado, si lo hay */
  margin?: SaleMargin;
  onClose: () => void;
}) => {
  const save = useSaveSaleMargin();
  const reset = useResetSaleMargin();
  const currency = sale.currency ?? "USD";
  const amount = Number(sale.amount);
  const initial = margin ?? { ...DEFAULT_MARGIN, note: "" };
  const [type, setType] = useState<MarginType>(initial.margin_type);
  const [value, setValue] = useState(fmtNum(initial.margin));
  const [note, setNote] = useState(initial.note);

  const m = type === "pct" ? Math.min(100, parseNum(value)) : parseNum(value);
  const keeps = saleProfit({ amount, margin_type: type, margin: m });

  // Al cambiar entre % y dinero se mantiene lo que queda
  const switchType = (t: MarginType) => {
    if (t === type) return;
    setValue(fmtNum(t === "amount" ? keeps : amount > 0 ? (keeps / amount) * 100 : 100));
    setType(t);
  };

  const handleSave = () => {
    save.mutateAsync({ sale_id: sale.id, margin_type: type, margin: m, note: note.trim() })
      .then(() => toast.success("Guardado"))
      .catch(() => toast.error("No se pudo guardar"));
    onClose();
  };
  const handleReset = () => {
    reset.mutateAsync(sale.id).catch(() => toast.error("No se pudo restablecer"));
    onClose();
  };

  return (
    <DialogContent className="sm:max-w-sm">
      <DialogHeader>
        <DialogTitle className="truncate">{sale.contact_name ?? "Venta"}</DialogTitle>
        <DialogDescription className="tabular-nums">{formatAmount(amount, currency)}</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <Field label="Te queda">
          <div className="flex gap-2">
            <Input autoFocus inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)}
              onFocus={(e) => e.currentTarget.select()} onKeyDown={(e) => { if (e.key === "Enter") handleSave(); }}
              className="tabular-nums" aria-label="Te queda" />
            <Segmented<MarginType> value={type} onChange={switchType} className="shrink-0 h-10 items-center"
              options={[{ value: "pct", label: "%" }, { value: "amount", label: getCurrencySymbol(currency) }]} />
          </div>
        </Field>
        <div className="rounded-xl bg-secondary/50 px-4 py-3 flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Beneficio</span>
          <span className="font-semibold tabular-nums">{formatAmount(keeps, currency)}</span>
        </div>
        <Field label="Nota">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Comisión, impuestos…" maxLength={120} />
        </Field>
      </div>
      <DialogFooter className="gap-2 sm:justify-between">
        {margin
          ? <Button variant="ghost" onClick={handleReset} className="text-muted-foreground">Volver al 100 %</Button>
          : <span />}
        <Button onClick={handleSave}>Guardar</Button>
      </DialogFooter>
    </DialogContent>
  );
};

export default SaleMarginDialog;
