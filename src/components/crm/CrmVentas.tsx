import { useState, useMemo, useEffect } from "react";
import { Plus, Loader2, X, Filter, Bot, Check, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  useContacts, useServices, useSales, useCreateSale, useUpdateSale, useDeleteSale,
} from "@/hooks/useCrmData";
import type { CrmSale } from "@/lib/supabase";
import { toast } from "sonner";
import SalesTable from "@/components/crm/SalesTable";
import SaleMarginDialog from "@/components/crm/SaleMarginDialog";
import { useSaleMargins } from "@/hooks/useProfitability";
import { useFinanceAccess } from "@/hooks/useFinanceAccess";
import { SalesSummary } from "@/components/crm/SalesTrendCard";
import ContactPicker from "@/components/crm/ContactPicker";
import DateRangePicker, { type DateRange, getMaxDateRange, toDateKey } from "@/components/crm/DateRangePicker";
import RenewalReminders from "@/components/crm/RenewalReminders";
import { addInterval, getReminders, latestSubscriptionSales } from "@/lib/renewals";
import { formatAmount, getCurrencyFlag, getCurrencySymbol } from "@/lib/currencies";

const fmtSaleAmt = (amount: number, currency?: string | null) => formatAmount(amount, currency);

type HistorySaleRow = {
  id: string; raw: CrmSale;
  dateStr: string; dateKey: string;
  contactName: string; serviceName: string; notes: string;
};

// Filtra las ventas; `skip` omite una dimensión (para calcular las opciones de esa misma dimensión en cascada).
function applyHistoryFilters(
  rows: HistorySaleRow[],
  dateFrom: string, dateTo: string, service: string, contact: string, currency: string,
  skip?: "service" | "currency"
) {
  let r = rows.filter(s => s.dateKey >= dateFrom && s.dateKey <= dateTo);
  if (skip !== "service"  && service)  r = r.filter(s => s.serviceName === service);
  if (contact)                         r = r.filter(s => s.contactName.toLowerCase().includes(contact.trim().toLowerCase()));
  if (skip !== "currency" && currency) r = r.filter(s => (s.raw.currency ?? "USD") === currency);
  return r;
}

const SELECT_CLS = "w-full h-12 px-3.5 rounded-xl border border-border bg-card text-base md:text-sm font-medium outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all appearance-none cursor-pointer";
const INPUT_CLS  = "w-full h-12 px-4 rounded-xl border border-border bg-card text-base md:text-sm font-medium outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all placeholder:text-muted-foreground/50";
const F_SELECT   = "w-full h-9 px-3 rounded-xl border border-border bg-card text-base md:text-xs font-medium outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all appearance-none cursor-pointer";
const F_INPUT    = "w-full h-9 px-3 rounded-xl border border-border bg-card text-base md:text-xs font-medium outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all";
const F_LABEL    = "text-[10px] font-bold uppercase tracking-widest text-muted-foreground/60";

const Chevron = () => (
  <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
      <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  </div>
);

const CrmVentas = () => {
  const { data: contacts = [] }                            = useContacts();
  const { data: services = [] }                            = useServices();
  const { data: salesData = [], isLoading: loadingSales }  = useSales();
  // Cuánto queda de cada venta (lo usa Rentabilidad para el beneficio)
  const { data: marginRows = [] } = useSaleMargins();
  const { rentabilidad: showMargins } = useFinanceAccess();
  const margins = useMemo(() => new Map(marginRows.map((m) => [m.sale_id, m])), [marginRows]);
  const [marginSale, setMarginSale] = useState<CrmSale | null>(null);
  const createSale  = useCreateSale();
  const updateSale  = useUpdateSale();
  const deleteSale  = useDeleteSale();

  // ─── Editar / eliminar ────────────────────────────────────────────────────
  const [saleModal, setSaleModal] = useState<
    | { mode: "edit";   sale: CrmSale }
    | { mode: "delete"; sale: CrmSale }
    | null
  >(null);
  const [justification, setJustification] = useState("");
  const [editAmount, setEditAmount]       = useState<number | "">("");
  const [editNotes, setEditNotes]         = useState("");
  const [editNextRenewal, setEditNextRenewal] = useState("");

  const openEditSale = (sale: CrmSale) => {
    setSaleModal({ mode: "edit", sale });
    setEditAmount(sale.amount);
    setEditNotes(sale.notes ?? "");
    setEditNextRenewal(sale.next_renewal_date ?? "");
    setJustification("");
  };
  const openDeleteSale = (sale: CrmSale) => { setSaleModal({ mode: "delete", sale }); setJustification(""); };
  const closeSaleModal = () => { setSaleModal(null); setJustification(""); };

  const handleConfirmEditSale = async () => {
    if (!saleModal || saleModal.mode !== "edit") return;
    if (!justification.trim()) { toast.error("La justificación es obligatoria"); return; }
    try {
      await updateSale.mutateAsync({
        id: saleModal.sale.id, amount: Number(editAmount), notes: editNotes || null,
        ...(saleModal.sale.next_renewal_date ? { next_renewal_date: editNextRenewal || null } : {}),
        justification: justification.trim(),
      });
      toast.success("Venta actualizada"); closeSaleModal();
    } catch { toast.error("Error al actualizar la venta"); }
  };

  const handleConfirmDeleteSale = async () => {
    if (!saleModal || saleModal.mode !== "delete") return;
    if (!justification.trim()) { toast.error("La justificación es obligatoria"); return; }
    try {
      await deleteSale.mutateAsync({ id: saleModal.sale.id, contactName: saleModal.sale.contact_name ?? "—", serviceName: saleModal.sale.service_name ?? "—", amount: saleModal.sale.amount, justification: justification.trim() });
      toast.success("Venta eliminada"); closeSaleModal();
    } catch { toast.error("Error al eliminar la venta"); }
  };

  // ─── Registrar venta ──────────────────────────────────────────────────────
  const [formOpen, setFormOpen]               = useState(false);
  const [selectedContact, setSelectedContact] = useState("");
  const [selectedService, setSelectedService] = useState("");
  const [saleNotes, setSaleNotes]             = useState("");
  const [saleAmount, setSaleAmount]           = useState<number | "">("");
  const [saleCurrency, setSaleCurrency]       = useState("USD");
  const [nextDate, setNextDate]               = useState("");   // vacío = sin recordatorio
  const [keepAmount, setKeepAmount]           = useState(false);

  const service = services.find(s => s.id === selectedService);
  // Si el contacto ya tiene una venta de este servicio, lo siguiente es un pago posterior.
  const hasPriorSale = !!service && salesData.some(s => s.contact_id === selectedContact && s.service_id === service.id);
  const isRepeatPayment = !!service?.is_recurring && hasPriorSale;
  const prior = service ? latestSubscriptionSales(salesData).get(`${selectedContact}|${service.id}`) : undefined;
  // Lo que toca cobrar en adelante: lo pactado con este contacto o, si no hay, lo del servicio.
  const recurringAmount = prior?.next_renewal_amount ?? service?.recurring_price ?? null;
  const recurringCurrency = prior?.next_renewal_currency ?? service?.recurring_currency ?? service?.currency ?? "USD";

  // Monto, moneda y fecha del recordatorio que se proponen.
  useEffect(() => {
    setKeepAmount(false);
    if (!service) { setSaleAmount(""); setNextDate(""); return; }
    const useRecurring = isRepeatPayment && recurringAmount != null;
    setSaleAmount(useRecurring ? recurringAmount : service.price);
    setSaleCurrency(useRecurring ? recurringCurrency : service.currency ?? "USD");
    setNextDate(service.is_recurring ? toDateKey(addInterval(new Date(), service.recurring_interval)) : "");
  }, [selectedContact, selectedService, isRepeatPayment]); // eslint-disable-line react-hooks/exhaustive-deps

  const closeForm = () => {
    setFormOpen(false);
    setSelectedContact(""); setSelectedService(""); setSaleNotes(""); setSaleAmount(""); setSaleCurrency("USD");
    setNextDate(""); setKeepAmount(false);
  };

  const isFormValid = selectedContact && selectedService && saleAmount !== "";

  const handleRegisterSale = async () => {
    const contact = contacts.find(c => c.id === selectedContact);
    if (!contact || !service || saleAmount === "" || isNaN(Number(saleAmount))) return;
    let notes = saleNotes;
    if (service.is_recurring) {
      const label = `[${hasPriorSale ? "Pago recurrente" : "Pago Inicial"}]`;
      notes = notes ? `${label} ${notes}` : label;
    }
    try {
      await createSale.mutateAsync({
        contact_id: contact.id, contact_name: contact.name,
        service_id: service.id, service_name: service.name,
        amount: Number(saleAmount), currency: saleCurrency,
        type: hasPriorSale ? "recurring" : "initial", notes: notes || null,
        ...(service.is_recurring && nextDate ? {
          next_renewal_date: nextDate,
          next_renewal_amount: keepAmount ? Number(saleAmount) : recurringAmount ?? Number(saleAmount),
          next_renewal_currency: keepAmount ? saleCurrency : recurringCurrency,
        } : {}),
      });
      toast.success("Venta registrada");
      closeForm();
    } catch { toast.error("Error al registrar la venta"); }
  };

  // ─── Recordatorios de cobro ───────────────────────────────────────────────
  const reminders = useMemo(() => getReminders(salesData), [salesData]);

  const registerFromReminder = (sale: CrmSale) => {
    setSelectedContact(sale.contact_id ?? "");
    setSelectedService(sale.service_id ?? "");
    setSaleNotes("");
    setFormOpen(true);
  };

  const deleteReminder = async (sale: CrmSale) => {
    const setDate = (date: string | null, justification: string) =>
      updateSale.mutateAsync({ id: sale.id, next_renewal_date: date, justification });
    try {
      await setDate(null, "Recordatorio de cobro eliminado");
      toast.success("Recordatorio eliminado", {
        action: {
          label: "Deshacer",
          onClick: () => { setDate(sale.next_renewal_date, "Recordatorio de cobro restaurado").catch(() => toast.error("No se pudo restaurar")); },
        },
      });
    } catch { toast.error("No se pudo eliminar el recordatorio"); }
  };

  // ─── Ventas pendientes de aprobación (hoy solo las genera el Agente IA) ───
  const [confirmingSaleId, setConfirmingSaleId] = useState<string | null>(null);
  const pendingApprovalSales = useMemo(
    () => salesData.filter(s => s.status === "pending_review"),
    [salesData]
  );

  const handleConfirmSale = async (sale: CrmSale, action: "confirm" | "reject") => {
    setConfirmingSaleId(sale.id + action);
    try {
      if (action === "confirm") {
        await updateSale.mutateAsync({
          id: sale.id, status: "confirmed", is_paid: true,
          paid_at: new Date().toISOString(),
          justification: "Confirmado manualmente desde panel de Ventas",
        });
        toast.success("Venta confirmada");
      } else {
        await updateSale.mutateAsync({ id: sale.id, status: "rejected", justification: "Rechazado manualmente desde panel de Ventas" });
        toast.success("Venta rechazada");
      }
    } catch (e) { toast.error(`Error: ${e instanceof Error ? e.message : String(e)}`); }
    finally { setConfirmingSaleId(null); }
  };

  // ─── Filtros: gobiernan los totales, la gráfica y el historial ────────────
  const [filterDateRange, setFilterDateRange] = useState<DateRange>(getMaxDateRange);
  const [filterService,  setFilterService]  = useState("");
  const [filterContact,  setFilterContact]  = useState("");
  const [filterCurrency, setFilterCurrency] = useState("");

  const filterDateFrom = toDateKey(filterDateRange.from);
  const filterDateTo   = toDateKey(filterDateRange.to);
  const maxRange = getMaxDateRange();
  const isAllTime = filterDateFrom === toDateKey(maxRange.from) && filterDateTo === toDateKey(maxRange.to);
  const hasFilters = !!(!isAllTime || filterService || filterContact || filterCurrency);

  const clearFilters = () => {
    setFilterDateRange(getMaxDateRange()); setFilterService("");
    setFilterContact(""); setFilterCurrency("");
  };

  const allSales: HistorySaleRow[] = useMemo(() => salesData.map(s => ({
    id: s.id, raw: s,
    dateStr:     new Date(s.created_at).toLocaleDateString("es-ES"),
    dateKey:     toDateKey(new Date(s.created_at)),
    contactName: s.contact_name ?? contacts.find(c => c.id === s.contact_id)?.name ?? "Contacto eliminado",
    serviceName: s.course_name ?? s.product_name ?? s.service_name ?? "—",
    notes:       s.notes ?? "",
  })), [salesData, contacts]);

  const filteredSales = useMemo(
    () => applyHistoryFilters(allSales, filterDateFrom, filterDateTo, filterService, filterContact, filterCurrency),
    [allSales, filterDateFrom, filterDateTo, filterService, filterContact, filterCurrency]
  );

  const filteredConfirmedSales = useMemo(
    () => filteredSales.map(s => s.raw).filter(s => s.status !== "pending_review" && s.status !== "rejected"),
    [filteredSales]
  );

  // Opciones de cada filtro, en cascada según los demás filtros activos.
  const serviceOptions = useMemo(() => {
    const rows = applyHistoryFilters(allSales, filterDateFrom, filterDateTo, filterService, filterContact, filterCurrency, "service");
    return [...new Set(rows.map(s => s.serviceName))].sort((a, b) => a.localeCompare(b));
  }, [allSales, filterDateFrom, filterDateTo, filterService, filterContact, filterCurrency]);

  const currencyOptions = useMemo(() => {
    const rows = applyHistoryFilters(allSales, filterDateFrom, filterDateTo, filterService, filterContact, filterCurrency, "currency");
    return [...new Set(rows.map(s => s.raw.currency ?? "USD"))].sort();
  }, [allSales, filterDateFrom, filterDateTo, filterService, filterContact, filterCurrency]);

  const rangeLabel = isAllTime
    ? "todo el historial"
    : [filterDateRange.from, filterDateRange.to].map(d => d.toLocaleDateString("es-ES", { day: "numeric", month: "short" })).join(" – ");

  return (
    <>
      <Dialog open={!!saleModal} onOpenChange={(o) => { if (!o) closeSaleModal(); }}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader><DialogTitle>{saleModal?.mode === "edit" ? "Editar transacción" : "Eliminar transacción"}</DialogTitle></DialogHeader>
          {saleModal && (
            <div className="space-y-4 py-1">
              <div className="bg-secondary/40 rounded-xl px-4 py-3 space-y-1 text-sm">
                <p className="font-medium">{saleModal.sale.contact_name ?? "—"}</p>
                <p className="text-muted-foreground text-xs">{saleModal.sale.product_name ?? saleModal.sale.service_name ?? "—"}</p>
                <p className="text-primary font-semibold">{fmtSaleAmt(saleModal.sale.amount, saleModal.sale.currency)}</p>
              </div>
              {saleModal.mode === "edit" && (
                <>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Nuevo monto</label>
                    <input type="number" min={0} step={0.01} value={editAmount} onChange={(e) => setEditAmount(e.target.value === "" ? "" : Number(e.target.value))} className={INPUT_CLS} />
                  </div>
                  {saleModal.sale.next_renewal_date && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Próximo cobro</label>
                      <input type="date" value={editNextRenewal} onChange={(e) => setEditNextRenewal(e.target.value)} className={INPUT_CLS} />
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Notas</label>
                    <Textarea value={editNotes} onChange={(e) => setEditNotes(e.target.value)} rows={2} className="text-base md:text-sm resize-none rounded-xl" placeholder="Observaciones..." />
                  </div>
                </>
              )}
              {saleModal.mode === "delete" && <p className="text-sm text-muted-foreground">Esta acción eliminará la transacción permanentemente.</p>}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Justificación <span className="text-destructive">*</span></label>
                <Textarea value={justification} onChange={(e) => setJustification(e.target.value)} rows={2} className="text-base md:text-sm resize-none rounded-xl" placeholder="Motivo de este cambio..." autoFocus />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={closeSaleModal}>Cancelar</Button>
            {saleModal?.mode === "edit" ? (
              <Button onClick={handleConfirmEditSale} disabled={!justification.trim() || editAmount === "" || updateSale.isPending}>
                {updateSale.isPending && <Loader2 size={14} className="animate-spin mr-1.5" />} Guardar
              </Button>
            ) : (
              <Button variant="destructive" onClick={handleConfirmDeleteSale} disabled={!justification.trim() || deleteSale.isPending}>
                {deleteSale.isPending && <Loader2 size={14} className="animate-spin mr-1.5" />} Eliminar
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="space-y-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight">Ventas</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Resumen, historial y registro de ventas</p>
          </div>
          {!formOpen && (
            <Button onClick={() => setFormOpen(true)} className="h-9 rounded-2xl text-sm font-semibold px-4 gap-2 shrink-0">
              <Plus size={14} /> Registrar venta
            </Button>
          )}
        </div>

        {/* ── Pendientes de aprobación ── */}
        {pendingApprovalSales.length > 0 && (
          <div className="border border-blue-200 bg-blue-50 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-blue-200 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-blue-500/15 flex items-center justify-center shrink-0">
                <Bot size={15} className="text-blue-600" />
              </div>
              <div>
                <p className="text-sm font-semibold text-blue-800">Ventas pendientes de aprobación</p>
                <p className="text-xs text-blue-600">Revisa y confirma o rechaza cada venta</p>
              </div>
              <span className="ml-auto text-xs font-bold bg-blue-500/15 text-blue-700 px-2 py-0.5 rounded-full">
                {pendingApprovalSales.length}
              </span>
            </div>
            <div className="divide-y divide-blue-100">
              {pendingApprovalSales.map(sale => (
                <div key={sale.id} className="px-5 py-3.5 flex items-center gap-3 flex-wrap">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate flex items-center gap-1.5">
                      {sale.contact_name ?? "Cliente desconocido"}
                      {sale.is_ai_sale && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 border border-blue-200 shrink-0">
                          <Bot size={9} /> IA
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {sale.product_name ?? sale.service_name ?? "Venta"} · {fmtSaleAmt(sale.amount, sale.currency)}
                      {sale.payment_method_type && <span className="ml-1.5 capitalize">· {sale.payment_method_type}</span>}
                    </p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      disabled={!!confirmingSaleId}
                      onClick={() => handleConfirmSale(sale, "confirm")}
                      className="h-9 px-3.5 rounded-xl text-xs font-bold text-white bg-emerald-500 hover:bg-emerald-600 transition-colors flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {confirmingSaleId === sale.id + "confirm" ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                      Confirmar
                    </button>
                    <button
                      disabled={!!confirmingSaleId}
                      onClick={() => handleConfirmSale(sale, "reject")}
                      className="h-9 px-3.5 rounded-xl text-xs font-bold text-destructive border border-destructive/30 hover:bg-destructive/5 transition-colors flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {confirmingSaleId === sale.id + "reject" ? <Loader2 size={12} className="animate-spin" /> : <XCircle size={12} />}
                      Rechazar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <RenewalReminders reminders={reminders} onRegister={registerFromReminder} onDelete={deleteReminder} />

        {/* ── Registrar venta ── */}
        {formOpen && (
          <div className="bg-card border rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2.5 mb-5">
              <h2 className="text-sm font-semibold">Registrar venta</h2>
              <button type="button" onClick={closeForm} aria-label="Cerrar" className="p-1.5 -mr-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors">
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Contacto</label>
                <ContactPicker contacts={contacts} value={selectedContact} onChange={setSelectedContact} />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sale-service" className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Servicio</label>
                <div className="relative">
                  <select id="sale-service" className={SELECT_CLS} value={selectedService} onChange={(e) => setSelectedService(e.target.value)}>
                    <option value="">Seleccionar...</option>
                    {services.map(s => <option key={s.id} value={s.id}>{s.name} — {fmtSaleAmt(s.price, s.currency)}</option>)}
                  </select>
                  <Chevron />
                </div>
              </div>

              {service?.is_recurring && service.recurring_price != null && (
                <p className="p-3 bg-secondary/40 rounded-xl border border-secondary text-xs text-muted-foreground">
                  {isRepeatPayment ? "Pago recurrente: " : `${fmtSaleAmt(service.price, service.currency)} ahora · luego `}
                  {fmtSaleAmt(service.recurring_price, service.recurring_currency ?? service.currency)} / {service.recurring_interval ?? "mensual"}
                </p>
              )}

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="sale-amount" className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                    Monto {getCurrencyFlag(saleCurrency)} {saleCurrency}
                  </label>
                  <input id="sale-amount" type="number" value={saleAmount} onChange={(e) => setSaleAmount(e.target.value === "" ? "" : Number(e.target.value))} min={0} placeholder="0.00" className={INPUT_CLS} />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="sale-notes" className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Notas <span className="font-normal normal-case">(opcional)</span></label>
                  <input id="sale-notes" type="text" value={saleNotes} onChange={(e) => setSaleNotes(e.target.value)} placeholder="Método de pago, detalles..." className={INPUT_CLS} />
                </div>
              </div>

              {service?.is_recurring && (
                <div className="space-y-2 p-3 bg-secondary/30 rounded-xl border border-secondary">
                  <label htmlFor="sale-next" className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Recordarme el próximo cobro el</label>
                  <input id="sale-next" type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} className={INPUT_CLS} />
                  {nextDate ? (
                    <label className="flex items-start gap-2 text-[11px] text-muted-foreground cursor-pointer">
                      <input type="checkbox" checked={keepAmount} onChange={(e) => setKeepAmount(e.target.checked)} className="mt-0.5 h-3.5 w-3.5 accent-primary shrink-0" />
                      <span>Usar este monto también en los próximos cobros de este cliente.</span>
                    </label>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">Sin fecha no se crea recordatorio.</p>
                  )}
                </div>
              )}

              <Button onClick={handleRegisterSale} disabled={!isFormValid || createSale.isPending} className="w-full h-12 rounded-xl text-sm font-bold gap-2">
                {createSale.isPending ? <Loader2 size={15} className="animate-spin" /> : <><Plus size={15} /> Guardar venta</>}
              </Button>
            </div>
          </div>
        )}

        {/* ── Filtros ── */}
        <div className="bg-card border rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Filter size={13} className="text-muted-foreground" />
            <h2 className="text-sm font-semibold flex-1">Filtros</h2>
            {hasFilters && (
              <button onClick={clearFilters} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors">
                <X size={11} /> Limpiar
              </button>
            )}
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="space-y-1">
              <p className={F_LABEL}>Fecha</p>
              <DateRangePicker value={filterDateRange} onChange={setFilterDateRange} />
            </div>
            <div className="space-y-1">
              <label htmlFor="filter-service" className={F_LABEL}>Servicio</label>
              <div className="relative">
                <select id="filter-service" className={F_SELECT} value={filterService} onChange={(e) => setFilterService(e.target.value)}>
                  <option value="">Todos</option>
                  {serviceOptions.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
                <Chevron />
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="filter-contact" className={F_LABEL}>Cliente</label>
              <input id="filter-contact" type="text" value={filterContact} onChange={(e) => setFilterContact(e.target.value)} placeholder="Buscar por nombre..." className={F_INPUT} />
            </div>
            <div className="space-y-1">
              <label htmlFor="filter-currency" className={F_LABEL}>Moneda</label>
              <div className="relative">
                <select id="filter-currency" className={F_SELECT} value={filterCurrency} onChange={(e) => setFilterCurrency(e.target.value)}>
                  <option value="">Todas</option>
                  {currencyOptions.map(c => <option key={c} value={c}>{getCurrencyFlag(c)} {c} — {getCurrencySymbol(c)}</option>)}
                </select>
                <Chevron />
              </div>
            </div>
          </div>
        </div>

        {/* ── Totales y gráfica ── */}
        <div className="bg-card border rounded-2xl p-5">
          <SalesSummary sales={filteredConfirmedSales} rangeLabel={rangeLabel} metricsClassName="grid-cols-2 sm:grid-cols-3" />
        </div>

        {/* ── Historial ── */}
        <div className="bg-card border rounded-2xl overflow-hidden">
          <h2 className="px-5 py-4 border-b text-sm font-semibold">Historial</h2>
          <SalesTable
            rows={filteredSales}
            isLoading={loadingSales}
            canEdit
            canDelete
            emptyText={hasFilters ? "Sin resultados con estos filtros." : "No hay ventas registradas."}
            totalCount={allSales.length}
            onEdit={openEditSale}
            onDelete={openDeleteSale}
            margins={margins}
            onEditMargin={showMargins ? setMarginSale : undefined}
          />
        </div>
      </div>
      <Dialog open={!!marginSale} onOpenChange={(o) => { if (!o) setMarginSale(null); }}>
        {marginSale && (
          <SaleMarginDialog key={marginSale.id} sale={marginSale} margin={margins.get(marginSale.id)} onClose={() => setMarginSale(null)} />
        )}
      </Dialog>
    </>
  );
};

export default CrmVentas;
