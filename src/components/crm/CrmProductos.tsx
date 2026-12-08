import { useState, useRef, useEffect, useMemo } from "react";
import {
  ArrowLeft, Plus, Trash2, Loader2, Package, ImageIcon,
  Check, Pencil, X, Link, FileText, ExternalLink,
  ChevronRight, ChevronLeft, SlidersHorizontal, DollarSign, CreditCard, Info,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { useCurrentUser, useStaffPermissions } from "@/hooks/useAuth";
import PaymentMethodsEditor from "@/components/shared/PaymentMethodsEditor";
import DeleteConfirmDialog from "@/components/shared/DeleteConfirmDialog";
import {
  useProducts, useUpsertProduct, useDeleteProduct,
  useProductPlans, useUpsertProductPlan, useDeleteProductPlan,
  usePricesByEntity, useUpsertPrices, useFaqsByEntity, useUpsertFaqs, useUpsertPaymentMethod,
} from "@/hooks/useCrmData";
import type { CrmProduct, CrmProductPlan } from "@/lib/supabase";
import PriceListEditor, { type PriceEntry } from "@/components/crm/PriceListEditor";
import FaqEditor, { type FaqEntry } from "@/components/crm/FaqEditor";
import {
  type RecurringInterval, type DraftPlan, emptyDraftPlan, PlanFields, DraftPlanCard,
  planFinalPrice, planFinalRecurringPrice, INTERVAL_LABELS,
} from "@/components/crm/PlanEditor";

import { formatAmount } from "@/lib/currencies";
const fmtProd = (amount: number, cur: string) => formatAmount(amount, cur);

// Navegación persistida (última vista y producto abierto).
const productosStorageKey = (suffix: "view" | "product_id") => `crm_productos_archivo_${suffix}`;

// ─── Image Slot ───────────────────────────────────────────────────────────────
function ImageSlot({ url, index, pathId, userId, onUploaded, onRemove, mainLabel = "Principal" }: {
  url?: string; index: number; pathId: string; userId: string;
  onUploaded: (url: string, index: number) => void;
  onRemove: (index: number) => void;
  mainLabel?: string;
}) {
  const [uploading, setUploading] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    setUploading(true);
    try {
      const ext = file.name.split(".").pop() ?? "jpg";
      const path = `${userId}/${pathId}/${Date.now()}-${index}.${ext}`;
      const { error } = await supabase.storage.from("product-images").upload(path, file, { upsert: true });
      if (error) throw error;
      const { data } = supabase.storage.from("product-images").getPublicUrl(path);
      onUploaded(data.publicUrl, index);
    } catch (e: any) { toast.error(e.message?.slice(0,80) ?? "Error al subir imagen"); }
    finally { setUploading(false); }
  };

  const isMain = index === 0;
  const cls = isMain ? "col-span-2 row-span-2 h-40" : "h-[76px]";

  return (
    <div
      className={`relative rounded-xl border-2 border-dashed border-border overflow-hidden flex items-center justify-center bg-secondary/30 ${cls} group cursor-pointer`}
      onClick={() => !url && ref.current?.click()}
    >
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
        onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ""; }} />
      {url ? (
        <>
          <img src={url} alt="" className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
            <button onClick={e => { e.stopPropagation(); ref.current?.click(); }}
              className="p-1.5 rounded-lg bg-white/20 text-white hover:bg-white/30"><Pencil size={12} /></button>
            <button onClick={e => { e.stopPropagation(); onRemove(index); }}
              className="p-1.5 rounded-lg bg-red-500/80 text-white hover:bg-red-600"><X size={12} /></button>
          </div>
        </>
      ) : uploading ? (
        <Loader2 size={16} className="animate-spin text-muted-foreground" />
      ) : (
        <div className="flex flex-col items-center gap-1 text-muted-foreground/50">
          <Plus size={isMain ? 20 : 14} />
          {isMain && <span className="text-[10px]">{mainLabel}</span>}
        </div>
      )}
    </div>
  );
}

// ─── Product Editor (productos digitales / archivo) ────────────────────────────
const WIZARD_STEPS_DIGITAL  = ["Información", "Imágenes Complementarias del producto", "Precio", "Entregable"] as const;

type ProductTabId = "info" | "imagenes" | "precio" | "entregable" | "ajustes";
const NEW_PRODUCT_DRAFT_KEY = "crm_new_product_draft";
const readNewProductDraft = () => { try { return JSON.parse(sessionStorage.getItem(NEW_PRODUCT_DRAFT_KEY) ?? "null"); } catch { return null; } };
const clearNewProductDraft = () => sessionStorage.removeItem(NEW_PRODUCT_DRAFT_KEY);

function ProductEditor({ initialProduct, onBack, canDelete = true }: {
  initialProduct: CrmProduct | null;
  onBack: () => void;
  canDelete?: boolean;
}) {
  const { user } = useCurrentUser();
  const upsertProduct  = useUpsertProduct();
  const deleteProduct  = useDeleteProduct();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [activeTab, setActiveTab]         = useState<ProductTabId>("info");
  const [showMobileContent, setShowMobileContent] = useState(false);

  const isNew = !initialProduct;
  // Read draft synchronously on mount — sessionStorage is sync so safe in useState initializers.
  // Only relevant for new (unsaved) products; existing products load from DB.
  const _d = useRef(isNew ? readNewProductDraft() : null);
  const d = _d.current;

  const [wizardStep, setWizardStep]       = useState(d?.wizardStep ?? (isNew ? 0 : -1));
  const [product, setProduct]             = useState<CrmProduct | null>(initialProduct);
  const [saving, setSaving]               = useState(false);
  const [name, setName]                   = useState(d?.name ?? initialProduct?.name ?? "");
  const [description, setDescription]     = useState(d?.description ?? initialProduct?.description ?? "");
  const [images, setImages]               = useState<string[]>(d?.images ?? initialProduct?.images ?? []);
  const [delivType, setDelivType]         = useState<"file"|"text">(d?.delivType ?? initialProduct?.deliverable_type ?? "file");
  const [delivText, setDelivText]         = useState(d?.delivText ?? initialProduct?.deliverable_text ?? "");
  const [delivFiles, setDelivFiles]       = useState<{ url: string; filename: string }[]>(d?.delivFiles ?? initialProduct?.deliverable_files ?? []);
  // Ref sincronizado con delivFiles para evitar closures obsoletos cuando se suben
  // varios archivos seguidos (el for-loop de handleFilesSelected llama a la misma
  // instancia de handleDelivUpload creada en este render, así que necesita leer el
  // valor más reciente sin esperar al próximo render).
  const delivFilesRef = useRef(delivFiles);
  useEffect(() => { delivFilesRef.current = delivFiles; }, [delivFiles]);
  const [uploadingDeliv, setUploadingDeliv] = useState(false);
  const delivRef = useRef<HTMLInputElement>(null);

  // Planes de precio (pago único o recurrente) — requieren que el producto ya exista
  const { data: plans = [] } = useProductPlans(product?.id ?? null);
  const upsertPlan = useUpsertProductPlan();
  const [newPlanDraft, setNewPlanDraft] = useState<DraftPlan | null>(null);
  const [savingNewPlan, setSavingNewPlan] = useState(false);
  const handleStartAddPlan = () => setNewPlanDraft(emptyDraftPlan(0));
  const handleCancelAddPlan = () => setNewPlanDraft(null);
  const handleSaveNewPlan = async () => {
    if (!newPlanDraft || !newPlanDraft.name.trim() || !product) return;
    setSavingNewPlan(true);
    try {
      const created = await upsertPlan.mutateAsync({
        product_id: product.id,
        name: newPlanDraft.name.trim(),
        price: newPlanDraft.price ? parseFloat(newPlanDraft.price) : 0,
        currency: newPlanDraft.currency,
        discount_pct: newPlanDraft.discountPct,
        is_recurring: newPlanDraft.isRecurring,
        recurring_price: newPlanDraft.isRecurring && newPlanDraft.recurringPrice ? parseFloat(newPlanDraft.recurringPrice) : null,
        recurring_currency: newPlanDraft.isRecurring ? newPlanDraft.currency : null,
        recurring_interval: newPlanDraft.isRecurring ? newPlanDraft.recurringInterval : null,
        recurring_discount_pct: newPlanDraft.isRecurring ? newPlanDraft.recurringDiscountPct : 0,
        sort_order: plans.length,
      });
      if (newPlanDraft.prices.length > 0) {
        await upsertPrices.mutateAsync({ entityType: "product_plan", entityId: created.id, prices: newPlanDraft.prices });
      }
      for (const pm of newPlanDraft.paymentMethods) {
        await upsertPaymentMethod.mutateAsync({
          entity_type: "product_plan",
          entity_id: created.id,
          type: pm.type!,
          label: pm.label ?? null,
          content: pm.content!,
          sort_order: pm.sort_order ?? 0,
          price_id: null,
          currency: pm.currency ?? null,
        });
      }
      toast.success("Plan creado");
      setNewPlanDraft(null);
    } catch {
      toast.error("Error al crear el plan");
    } finally {
      setSavingNewPlan(false);
    }
  };

  const upsertPrices = useUpsertPrices();
  const upsertPaymentMethod = useUpsertPaymentMethod();
  const upsertFaqs = useUpsertFaqs();
  const { data: existingFaqs = [] } = useFaqsByEntity("product", product?.id ?? null);
  const [faqs, setFaqs] = useState<FaqEntry[]>(d?.faqs ?? []);
  useEffect(() => {
    if (!product?.id) return;
    setFaqs(existingFaqs.map(f => ({ question: f.question, answer: f.answer })));
  }, [existingFaqs, product?.id]);

  // Persist draft to sessionStorage for recovery after tab switch / remount.
  // Only active while the product has no ID yet (before first save).
  useEffect(() => {
    if (!isNew || product?.id) return;
    sessionStorage.setItem(NEW_PRODUCT_DRAFT_KEY, JSON.stringify({
      wizardStep, name, description, images, delivType, delivText, delivFiles, faqs,
    }));
  }, [wizardStep, name, description, images, delivType, delivText, delivFiles, faqs]);

  // Once the product gets saved and has an ID: update localStorage so the
  // parent can restore to this product on next remount, and clear the draft.
  useEffect(() => {
    if (!product?.id) return;
    localStorage.setItem(productosStorageKey("product_id"), product.id);
    clearNewProductDraft();
  }, [product?.id]);

  const buildPayload = () => ({
    ...(product?.id ? { id: product.id } : {}),
    name: name.trim(),
    description: description || null,
    is_active: true,
    images,
    product_kind: "archivo" as const,
    deliverable_type: delivType,
    deliverable_url: null,
    deliverable_files: delivType === "file" ? delivFiles : [],
    deliverable_text: delivType === "text" ? (delivText || null) : null,
  });

  const handleSave = async (andNext?: boolean) => {
    if (!name.trim()) { toast.error("El nombre es obligatorio"); return; }
    setSaving(true);
    try {
      const saved = await upsertProduct.mutateAsync(buildPayload());
      setProduct(saved);
      await upsertFaqs.mutateAsync({ entityType: "product", entityId: saved.id, faqs });
      toast.success(product ? "Producto actualizado" : "Producto creado");
      if (andNext) setWizardStep(1);
    } catch (e: any) { toast.error(e.message?.slice(0,100) ?? "Error al guardar"); }
    finally { setSaving(false); }
  };

  const handleImageUploaded = async (url: string, index: number) => {
    const updated = [...images];
    if (index >= updated.length) updated.push(url);
    else updated[index] = url;
    setImages(updated);
    if (product) await upsertProduct.mutateAsync({ id: product.id, name, images: updated });
  };

  const handleImageRemove = async (index: number) => {
    const updated = images.filter((_, i) => i !== index);
    setImages(updated);
    if (product) await upsertProduct.mutateAsync({ id: product.id, name, images: updated });
  };

  const handleDelivUpload = async (file: File) => {
    if (!product) return;
    const ALLOWED_MIME = ["application/pdf", "application/zip", "application/x-zip-compressed", "application/x-zip"];
    if (!ALLOWED_MIME.includes(file.type)) { toast.error(`"${file.name}": solo se permiten archivos PDF o ZIP`); return; }
    if (file.size > 52428800) { toast.error(`"${file.name}" supera 50 MB`); return; }
    setUploadingDeliv(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "pdf";
      const path = `${user!.id}/${product.id}/${Date.now()}-${Math.random().toString(36).slice(2,8)}.${ext}`;
      const { error } = await supabase.storage.from("product-deliverables").upload(path, file, { upsert: true });
      if (error) throw error;
      // El bucket es privado — guardamos la URL pública como referencia de path,
      // la signed URL se genera en el edge function al momento del envío
      const { data } = supabase.storage.from("product-deliverables").getPublicUrl(path);
      const updated = [...delivFilesRef.current, { url: data.publicUrl, filename: file.name }];
      setDelivFiles(updated);
      delivFilesRef.current = updated;
      await upsertProduct.mutateAsync({ id: product.id, name, deliverable_type: "file", deliverable_files: updated });
      toast.success("Archivo subido");
    } catch (e: any) { toast.error(e.message?.slice(0,80) ?? "Error"); }
    finally { setUploadingDeliv(false); }
  };

  const handleFilesSelected = async (files: File[]) => {
    for (const f of files) await handleDelivUpload(f);
  };

  const handleDelivRemove = async (index: number) => {
    if (!product) return;
    const updated = delivFilesRef.current.filter((_, i) => i !== index);
    setDelivFiles(updated);
    delivFilesRef.current = updated;
    try {
      await upsertProduct.mutateAsync({ id: product.id, name, deliverable_files: updated });
      toast.success("Archivo eliminado");
    } catch { toast.error("Error al eliminar el archivo"); }
  };

  const handleDelivSave = async () => {
    if (!product) return;
    await upsertProduct.mutateAsync({
      id: product.id, name, deliverable_type: delivType,
      deliverable_url: null,
      deliverable_files: delivType === "file" ? delivFiles : [],
      deliverable_text: delivType === "text" ? (delivText || null) : null,
    });
    toast.success("Entregable guardado");
  };

  // ── Secciones reutilizables (llamadas como funciones, no como componentes JSX)
  const InfoSection = () => (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <label className="text-xs font-medium text-muted-foreground">Imagen principal</label>
        <div className="max-w-[200px]">
          <ImageSlot url={images[0]} index={0} pathId={product?.id ?? "new"} userId={user!.id}
            onUploaded={handleImageUploaded} onRemove={handleImageRemove} />
        </div>
      </div>
      <div className="space-y-1.5">
        <label className="text-xs font-medium text-muted-foreground">Nombre <span className="text-destructive">*</span></label>
        <Input value={name} onChange={e => setName(e.target.value)} placeholder="Ej: Ebook de Marketing Digital" className="h-9 text-base md:text-sm" />
      </div>
      <div className="space-y-1.5">
        <label className="text-xs font-medium text-muted-foreground">Descripción</label>
        <textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} placeholder="Describe tu producto..."
          className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base md:text-sm resize-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      </div>
      <FaqEditor value={faqs} onChange={setFaqs} />
    </div>
  );

  const ImagesSection = () => (
    <div className="space-y-3">
      <div className="grid grid-cols-4 gap-2">
        {[...images.map((url, i) => ({ url, i })), { url: undefined as string | undefined, i: images.length }].map(({ url, i }) => (
          <ImageSlot key={i} url={url} index={i} pathId={product?.id ?? "new"} userId={user!.id}
            onUploaded={handleImageUploaded} onRemove={handleImageRemove} mainLabel="Agregar Imágenes" />
        ))}
      </div>
      <p className="text-[10px] text-muted-foreground/60">Sin límite de imágenes</p>
    </div>
  );

  const PriceSection = () => (
    <div className="space-y-3">
      {!product ? (
        <p className="text-xs text-muted-foreground/60 italic">Guarda la información básica primero para poder crear planes.</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Cada plan puede ser de pago único o recurrente, con sus propios precios en otras monedas y métodos de pago.
            Si no hay ningún plan, el producto queda sin precio.
          </p>
          {plans.map(p => <ProductPlanRow key={p.id} plan={p} productId={product.id} />)}
          {newPlanDraft && (
            <div className="space-y-2">
              <DraftPlanCard plan={newPlanDraft} onChange={setNewPlanDraft} onRemove={handleCancelAddPlan} />
              <div className="flex gap-2">
                <Button size="sm" onClick={handleSaveNewPlan} disabled={savingNewPlan || !newPlanDraft.name.trim()} className="gap-1.5">
                  {savingNewPlan && <Loader2 size={12} className="animate-spin" />} Guardar plan
                </Button>
                <Button size="sm" variant="outline" onClick={handleCancelAddPlan}>Cancelar</Button>
              </div>
            </div>
          )}
          {!newPlanDraft && (
            plans.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border py-10 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-muted/60 flex items-center justify-center mx-auto">
                  <DollarSign size={22} className="text-muted-foreground/30" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-muted-foreground">Aún no tienes planes</p>
                  <p className="text-xs text-muted-foreground/50 mt-0.5">Crea tu primer plan de precio para este producto</p>
                </div>
                <Button size="sm" onClick={handleStartAddPlan} className="gap-1.5 mx-auto">
                  <Plus size={13} /> Añadir plan
                </Button>
              </div>
            ) : (
              <button onClick={handleStartAddPlan} className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
                <Plus size={12} /> Añadir plan
              </button>
            )
          )}
        </>
      )}
    </div>
  );

  const DelivSection = () => (
    <div className="space-y-4">
      <div className="flex gap-2 flex-wrap">
        {(["file","text"] as const).map(t => (
          <button key={t} onClick={() => setDelivType(t)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${delivType === t ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border hover:bg-secondary"}`}>
            {t === "file" ? <><FileText size={12} /> Archivo (PDF/ZIP)</> : <><Link size={12} /> Texto / Link</>}
          </button>
        ))}
      </div>
      {delivType === "file" && (
        <div className="space-y-2">
          <input ref={delivRef} type="file" multiple accept=".pdf,.zip,application/pdf,application/zip,application/x-zip-compressed" className="hidden"
            onChange={e => { const fs = Array.from(e.target.files ?? []); if (fs.length) handleFilesSelected(fs); e.target.value = ""; }} />
          {delivFiles.map((f, i) => (
            <div key={f.url} className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-secondary/40 border">
              <FileText size={14} className="text-muted-foreground shrink-0" />
              <span className="text-xs flex-1 truncate">{f.filename}</span>
              <button
                onClick={async () => {
                  try {
                    const url = new URL(f.url);
                    const path = url.pathname.split("/product-deliverables/")[1];
                    const { data } = await supabase.storage.from("product-deliverables").createSignedUrl(path, 300);
                    if (data?.signedUrl) window.open(data.signedUrl, "_blank");
                  } catch { toast.error("No se pudo abrir el archivo"); }
                }}
                className="text-primary shrink-0"
              >
                <ExternalLink size={13} />
              </button>
              <button onClick={() => handleDelivRemove(i)} className="text-muted-foreground hover:text-destructive shrink-0">
                <X size={13} />
              </button>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => delivRef.current?.click()} disabled={uploadingDeliv || !product} className="h-8 text-xs gap-1.5">
            {uploadingDeliv ? <Loader2 size={12} className="animate-spin" /> : <FileText size={12} />}
            {uploadingDeliv ? "Subiendo..." : delivFiles.length > 0 ? "Añadir otro archivo" : "Subir PDF o ZIP"}
          </Button>
          {delivFiles.length > 1 && (
            <p className="text-[10px] text-muted-foreground/60">Se enviarán los {delivFiles.length} archivos, uno por uno, al confirmar la venta.</p>
          )}
        </div>
      )}
      {delivType === "text" && (
        <textarea value={delivText} onChange={e => setDelivText(e.target.value)} rows={3}
          placeholder="Ej: https://drive.google.com/... o instrucciones de acceso"
          className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base md:text-sm resize-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      )}
      <p className="text-xs text-emerald-600 flex items-center gap-1.5"><Check size={11} /> Si usas Agente IA, podrá enviar automáticamente el producto digital al confirmar la venta</p>
    </div>
  );

  const AjustesSection = () => (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">Elimina este producto permanentemente, junto con sus planes y métodos de pago.</p>
      {canDelete && (
        <Button
          variant="outline"
          onClick={() => setConfirmDelete(true)}
          className="text-destructive hover:bg-destructive/10 hover:text-destructive border-destructive/30"
        >
          <Trash2 size={13} className="mr-1.5" /> Eliminar producto
        </Button>
      )}
    </div>
  );

  if (!user) return null;

  const WIZARD_STEPS = WIZARD_STEPS_DIGITAL;

  // ── Wizard mode (new product) ──────────────────────────────────────────────
  if (wizardStep >= 0) {
    const TOTAL = WIZARD_STEPS.length;
    const next = () => { if (wizardStep < TOTAL - 1) setWizardStep(s => s + 1); else onBack(); };
    const isLast = wizardStep === TOTAL - 1;

    return (
      <div className="max-w-lg mx-auto space-y-6">
        {/* Header */}
        <div>
          <button onClick={onBack}
            className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground mb-3 transition-colors">
            <ArrowLeft size={12} /> Cancelar
          </button>
          <h2 className="text-lg font-semibold">Nuevo producto</h2>
          <p className="text-sm text-muted-foreground">{WIZARD_STEPS[wizardStep]} — Paso {wizardStep + 1} de {TOTAL}</p>
        </div>

        {/* Step indicator */}
        <div className="flex items-center gap-2">
          {WIZARD_STEPS.map((_, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-semibold transition-colors ${
                i < wizardStep ? "bg-primary text-primary-foreground" :
                i === wizardStep ? "bg-primary text-primary-foreground" :
                "bg-secondary text-muted-foreground"
              }`}>
                {i < wizardStep ? <Check size={12} /> : i + 1}
              </div>
              {i < TOTAL - 1 && <div className={`flex-1 h-0.5 rounded w-6 ${i < wizardStep ? "bg-primary" : "bg-border"}`} />}
            </div>
          ))}
        </div>

        {/* Step content */}
        <div className="bg-card border rounded-2xl p-6">
          <h3 className="text-sm font-semibold mb-4">{WIZARD_STEPS[wizardStep]}</h3>
          {wizardStep === 0 && InfoSection()}
          {wizardStep === 1 && ImagesSection()}
          {wizardStep === 2 && PriceSection()}
          {wizardStep === 3 && DelivSection()}
        </div>

        {/* Navigation */}
        <div className="flex gap-2 justify-between">
          {wizardStep > 0 && (
            <Button variant="outline" size="sm" onClick={() => setWizardStep(s => s - 1)} className="h-9 text-xs">
              <ArrowLeft size={12} className="mr-1" /> Atrás
            </Button>
          )}
          <div className="flex gap-2 ml-auto">
            {wizardStep === 0 ? (
              <Button onClick={() => handleSave(true)} disabled={saving || !name.trim()} className="h-9 px-5 gap-1.5">
                {saving ? <Loader2 size={13} className="animate-spin" /> : null}
                {saving ? "Guardando..." : "Crear y continuar →"}
              </Button>
            ) : wizardStep === 3 ? (
              <Button size="sm" onClick={async () => { await handleDelivSave(); next(); }} disabled={saving} className="h-9 text-xs gap-1.5">
                {saving && <Loader2 size={12} className="animate-spin" />} Guardar y finalizar
              </Button>
            ) : (
              <Button size="sm" onClick={next} className="h-9 text-xs">
                {isLast ? "Finalizar" : "Continuar →"}
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── Full edit mode (existing product) — menú de tabs (mismo patrón que Ajustes/CrmServices) ──
  const TABS: { id: ProductTabId; label: string; description: string; icon: typeof Info }[] = [
    { id: "info",       label: "Información", description: "Imagen principal, nombre, descripción y FAQ", icon: Info },
    { id: "imagenes",   label: "Imágenes",    description: "Imágenes complementarias del producto",       icon: ImageIcon },
    { id: "precio",     label: "Precio",      description: "Planes de precio, pago único o recurrente",   icon: DollarSign },
    { id: "entregable", label: "Entregable",  description: "Archivo o texto que recibe el cliente",        icon: FileText },
    { id: "ajustes",    label: "Ajustes",     description: "Eliminar producto",                            icon: SlidersHorizontal },
  ];
  const activeTabDef = TABS.find(t => t.id === activeTab) ?? TABS[0];
  const handleSelectTab = (id: ProductTabId) => { setActiveTab(id); setShowMobileContent(true); };

  const renderTabContent = () => (
    <>
      {activeTab === "info" && InfoSection()}
      {activeTab === "imagenes" && ImagesSection()}
      {activeTab === "precio" && PriceSection()}
      {activeTab === "entregable" && DelivSection()}
      {activeTab === "ajustes" && AjustesSection()}
    </>
  );

  const HeaderBlock = () => (
    <div className="flex items-start justify-between gap-3 flex-wrap">
      <div>
        <button onClick={onBack}
          className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground mb-2 transition-colors">
          <ArrowLeft size={12} /> Volver
        </button>
        <h2 className="text-lg font-semibold">{name}</h2>
      </div>
      <Button onClick={() => handleSave()} disabled={saving} className="h-9 px-5">
        {saving && <Loader2 size={13} className="animate-spin mr-1.5" />}
        {saving ? "Guardando..." : "Guardar cambios"}
      </Button>
    </div>
  );

  return (
    <>
      <DeleteConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        onConfirm={async () => { await deleteProduct.mutateAsync(product!.id); toast.success("Producto eliminado"); onBack(); }}
        isPending={deleteProduct.isPending}
        description="Se eliminará el producto permanentemente junto con sus planes y métodos de pago. Esta acción no se puede deshacer."
      />

      {/* ── Mobile ── */}
      <div className="lg:hidden">
        {!showMobileContent ? (
          <div className="space-y-6">
            <HeaderBlock />
            <div className="bg-card border rounded-2xl overflow-hidden divide-y divide-border/50">
              {TABS.map(t => (
                <button
                  key={t.id}
                  onClick={() => handleSelectTab(t.id)}
                  className="w-full flex items-center gap-3 px-4 py-3.5 text-left hover:bg-secondary/60 transition-colors"
                >
                  <div className="w-8 h-8 rounded-xl bg-secondary flex items-center justify-center shrink-0">
                    <t.icon size={15} className="text-muted-foreground" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium leading-tight">{t.label}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{t.description}</p>
                  </div>
                  <ChevronRight size={14} className="shrink-0 text-muted-foreground/30" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <button
              onClick={() => setShowMobileContent(false)}
              className="flex items-center gap-0.5 text-primary text-sm font-medium -ml-1 hover:opacity-75 transition-opacity"
            >
              <ChevronLeft size={20} />
              {name || "Producto"}
            </button>
            <div>
              <h2 className="text-xl font-semibold leading-tight">{activeTabDef.label}</h2>
              <p className="text-sm text-muted-foreground mt-0.5">{activeTabDef.description}</p>
            </div>
            {renderTabContent()}
          </div>
        )}
      </div>

      {/* ── Desktop ── */}
      <div className="hidden lg:block space-y-6">
        <HeaderBlock />

        <div className="overflow-x-auto" style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}>
          <div className="inline-flex items-center gap-0.5 bg-secondary/60 rounded-xl p-1 min-w-max">
            {TABS.map(t => (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
                  activeTab === t.id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}>
                <t.icon size={13} className="shrink-0" /> {t.label}
              </button>
            ))}
          </div>
        </div>
        <div className="bg-card border rounded-2xl p-6">
          {renderTabContent()}
        </div>
      </div>
    </>
  );
}

// ─── Fila de plan de producto (edición en vivo, autoguardado) ─────────────────
function ProductPlanRow({ plan, productId }: { plan: CrmProductPlan; productId: string }) {
  const upsertPlan   = useUpsertProductPlan();
  const deletePlan   = useDeleteProductPlan();
  const upsertPrices = useUpsertPrices();

  const [expanded, setExpanded] = useState(false);
  const [name, setName]                             = useState(plan.name);
  const [price, setPrice]                           = useState(plan.price != null ? String(plan.price) : "");
  const [currency, setCurrency]                     = useState(plan.currency);
  const [discountPct, setDiscountPct]               = useState(plan.discount_pct ?? 0);
  const [isRecurring, setIsRecurring]               = useState(plan.is_recurring);
  const [recurringPrice, setRecurringPrice]         = useState(plan.recurring_price != null ? String(plan.recurring_price) : "");
  const [recurringInterval, setRecurringInterval]   = useState<RecurringInterval>(plan.recurring_interval ?? "mensual");
  const [recurringDiscountPct, setRecurringDiscountPct] = useState(plan.recurring_discount_pct ?? 0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting]           = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<"idle" | "saving" | "saved">("idle");

  const { data: existingPrices = [] } = usePricesByEntity("product_plan", plan.id);
  const [prices, setPrices] = useState<PriceEntry[]>([]);
  useEffect(() => {
    setPrices(existingPrices.map(p => ({ currency: p.currency, price: p.price, discount_pct: p.discount_pct ?? null })));
  }, [existingPrices]);
  const pricesSaveTimer = useRef<ReturnType<typeof setTimeout>>();
  const handlePricesChange = (next: PriceEntry[]) => {
    setPrices(next);
    clearTimeout(pricesSaveTimer.current);
    pricesSaveTimer.current = setTimeout(() => {
      upsertPrices.mutate(
        { entityType: "product_plan", entityId: plan.id, prices: next },
        { onError: () => toast.error("Error al guardar los precios adicionales del plan") }
      );
    }, 800);
  };
  useEffect(() => () => clearTimeout(pricesSaveTimer.current), []);

  const isFirstRender = useRef(true);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    if (isFirstRender.current) { isFirstRender.current = false; return; }
    clearTimeout(saveTimer.current);
    setAutoSaveStatus("saving");
    saveTimer.current = setTimeout(async () => {
      try {
        await upsertPlan.mutateAsync({
          id: plan.id,
          product_id: productId,
          name: name.trim() || plan.name,
          price: price ? parseFloat(price) : 0,
          currency,
          discount_pct: discountPct,
          is_recurring: isRecurring,
          recurring_price: isRecurring && recurringPrice ? parseFloat(recurringPrice) : null,
          recurring_currency: isRecurring ? currency : null,
          recurring_interval: isRecurring ? recurringInterval : null,
          recurring_discount_pct: isRecurring ? recurringDiscountPct : 0,
        });
        setAutoSaveStatus("saved");
        setTimeout(() => setAutoSaveStatus("idle"), 1500);
      } catch {
        toast.error("Error al guardar el plan");
        setAutoSaveStatus("idle");
      }
    }, 800);
    return () => clearTimeout(saveTimer.current);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, price, currency, discountPct, isRecurring, recurringPrice, recurringInterval, recurringDiscountPct]);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deletePlan.mutateAsync({ id: plan.id, productId });
      toast.success("Plan eliminado");
    } catch {
      toast.error("Error al eliminar el plan");
      setDeleting(false);
    }
  };

  const recurringFinal = planFinalRecurringPrice(plan);
  const priceSummary = `${formatAmount(planFinalPrice(plan), plan.currency)}${
    plan.is_recurring && recurringFinal != null
      ? ` + ${formatAmount(recurringFinal, plan.recurring_currency ?? plan.currency)}/${INTERVAL_LABELS[plan.recurring_interval ?? "mensual"]}`
      : ""
  }`;

  const deleteDialog = (
    <DeleteConfirmDialog
      open={confirmDelete}
      onOpenChange={setConfirmDelete}
      onConfirm={handleDelete}
      isPending={deleting}
      description={`Se eliminará el plan "${plan.name}" permanentemente.`}
    />
  );

  if (!expanded) {
    return (
      <>
        {deleteDialog}
        <button
          onClick={() => setExpanded(true)}
          className="w-full flex items-center gap-3 bg-secondary/20 border rounded-xl px-4 py-3 hover:border-primary/40 transition-colors text-left"
        >
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{plan.name}</p>
            <p className="text-xs text-muted-foreground mt-0.5 truncate">{priceSummary}</p>
          </div>
          <ChevronRight size={14} className="shrink-0 text-muted-foreground/40" />
        </button>
      </>
    );
  }

  return (
    <div className="bg-secondary/20 border rounded-xl p-4 space-y-3">
      {deleteDialog}
      <div className="flex items-center justify-between gap-2">
        <button onClick={() => setExpanded(false)} className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors">
          <ChevronLeft size={13} />
          {plan.name}
          {autoSaveStatus === "saving" && <Loader2 size={11} className="animate-spin" />}
          {autoSaveStatus === "saved" && <Check size={11} className="text-emerald-500" />}
        </button>
        <button onClick={() => setConfirmDelete(true)} className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors">
          <Trash2 size={13} />
        </button>
      </div>
      <PlanFields
        name={name} price={price} currency={currency} discountPct={discountPct}
        isRecurring={isRecurring} recurringPrice={recurringPrice} recurringInterval={recurringInterval} recurringDiscountPct={recurringDiscountPct}
        onChange={patch => {
          if (patch.name !== undefined) setName(patch.name);
          if (patch.price !== undefined) setPrice(patch.price);
          if (patch.currency !== undefined) setCurrency(patch.currency);
          if (patch.discountPct !== undefined) setDiscountPct(patch.discountPct);
          if (patch.isRecurring !== undefined) setIsRecurring(patch.isRecurring);
          if (patch.recurringPrice !== undefined) setRecurringPrice(patch.recurringPrice);
          if (patch.recurringInterval !== undefined) setRecurringInterval(patch.recurringInterval);
          if (patch.recurringDiscountPct !== undefined) setRecurringDiscountPct(patch.recurringDiscountPct);
        }}
      />
      <div className="pt-2 border-t border-border/50 space-y-1.5">
        <label className="text-[11px] text-muted-foreground">Precio en otra moneda (opcional)</label>
        <PriceListEditor value={prices} onChange={handlePricesChange} baseCurrency={currency} />
      </div>
      <div className="pt-2 border-t border-border/50 space-y-2">
        <div className="flex items-center gap-1.5">
          <CreditCard size={12} className="text-muted-foreground" />
          <span className="text-xs font-medium text-muted-foreground">Métodos de pago</span>
        </div>
        <PaymentMethodsEditor entityType="product_plan" entityId={plan.id} prices={existingPrices} baseCurrency={currency} />
      </div>
    </div>
  );
}

// ─── Tarjeta de producto ───────────────────────────────────────────────────────
function ProductGridCard({ product: p, canEdit, onEdit }: {
  product: CrmProduct; canEdit: boolean; onEdit: () => void;
}) {
  // El precio sale de los Planes — el "price" propio del producto queda legado/sin usar.
  const { data: plans = [] } = useProductPlans(p.id);
  const cheapestPlan = plans
    .filter(pl => pl.is_active)
    .reduce<CrmProductPlan | null>((min, pl) => (min === null || planFinalPrice(pl) < planFinalPrice(min) ? pl : min), null);

  return (
    <div
      className={`bg-card border rounded-2xl overflow-hidden hover:shadow-sm transition-shadow group ${canEdit ? "cursor-pointer" : "cursor-default"}`}
      onClick={() => canEdit && onEdit()}>
      <div className="h-28 bg-secondary/30 overflow-hidden">
        {p.images[0]
          ? <img src={p.images[0]} alt={p.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
          : <div className="w-full h-full flex items-center justify-center"><Package size={24} className="text-muted-foreground/20" /></div>
        }
      </div>
      <div className="p-3.5 space-y-1.5">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-semibold truncate flex-1">{p.name}</p>
        </div>
        <p className="text-sm font-medium text-primary">
          {cheapestPlan ? `Desde ${fmtProd(planFinalPrice(cheapestPlan), cheapestPlan.currency)}` : <span className="text-xs text-muted-foreground font-normal">Sin precio</span>}
        </p>
        {!p.is_active && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-secondary text-muted-foreground">Oculto</span>}
      </div>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function CrmProductos({ canEdit = true, canCreate = true, canDelete = true, onExit }: {
  canEdit?: boolean; canCreate?: boolean; canDelete?: boolean;
  onExit?: () => void;
}) {
  const { user } = useCurrentUser();
  const { data: allProductsRaw = [], isLoading } = useProducts();

  const { allowedIds } = useStaffPermissions();
  const allowedProductIds = allowedIds("productos_digitales");

  const allProducts = useMemo(
    () => allProductsRaw.filter(p => p.product_kind === "archivo" && (!allowedProductIds || allowedProductIds.includes(p.id))),
    [allProductsRaw, allowedProductIds]
  );

  // El asistente de producto nuevo se puede restaurar de inmediato; para editar uno
  // existente se empieza en la lista y se restaura cuando cargan los datos.
  const [view, setViewRaw] = useState<"list" | "product">(() => {
    const savedView   = localStorage.getItem(productosStorageKey("view"));
    const savedProdId = localStorage.getItem(productosStorageKey("product_id"));
    return savedView === "product" && !savedProdId && canCreate ? "product" : "list";
  });
  const [selectedProduct, setSelectedProductRaw] = useState<CrmProduct | null>(null);
  const navRestored = useRef(false);

  const setView = (v: "list" | "product") => {
    localStorage.setItem(productosStorageKey("view"), v);
    setViewRaw(v);
  };
  const setSelectedProduct = (p: CrmProduct | null) => {
    if (p?.id) localStorage.setItem(productosStorageKey("product_id"), p.id);
    else localStorage.removeItem(productosStorageKey("product_id"));
    setSelectedProductRaw(p);
  };

  // Restaura la navegación una sola vez, para no pisar lo que haga el usuario en refetches.
  useEffect(() => {
    if (navRestored.current || isLoading) return;
    navRestored.current = true;
    if (localStorage.getItem(productosStorageKey("view")) !== "product") return;
    const savedProdId = localStorage.getItem(productosStorageKey("product_id"));
    const savedProd   = savedProdId ? allProducts.find(p => p.id === savedProdId) ?? null : null;
    // Producto borrado o permisos cambiados desde la última visita → volver a la lista
    if ((savedProdId && !savedProd) || (savedProdId ? !canEdit : !canCreate)) {
      localStorage.setItem(productosStorageKey("view"), "list");
      return;
    }
    setSelectedProductRaw(savedProd);
    setViewRaw("product");
  }, [isLoading, allProducts, canEdit, canCreate]);

  if (!user) return null;

  if (view === "product") return (
    <ProductEditor
      initialProduct={selectedProduct}
      canDelete={canDelete}
      onBack={() => {
        clearNewProductDraft();
        setView("list");
        setSelectedProduct(null);
      }}
    />
  );

  if (isLoading) return (
    <div className="flex items-center justify-center h-40"><Loader2 size={20} className="animate-spin text-muted-foreground" /></div>
  );

  const startNew = () => { setSelectedProduct(null); setView("product"); };

  return (
    <div className="space-y-4">
      {onExit && (
        <button onClick={onExit} className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft size={12} /> Volver
        </button>
      )}
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{allProducts.length} producto{allProducts.length !== 1 ? "s" : ""}</p>
        {canCreate && (
          <Button size="sm" onClick={startNew} className="h-9 text-sm font-semibold gap-1.5 rounded-2xl shrink-0">
            <Plus size={13} /> Nuevo producto
          </Button>
        )}
      </div>

      {allProducts.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 gap-4 text-center bg-card border border-dashed rounded-2xl">
          <div className="w-14 h-14 rounded-2xl bg-primary/8 flex items-center justify-center">
            <Package size={24} className="text-primary/60" />
          </div>
          <div>
            <p className="text-sm font-semibold">Sin productos todavía</p>
            <p className="text-xs text-muted-foreground mt-1">Crea tu primer producto para empezar a vender</p>
          </div>
          {canCreate && (
            <Button size="sm" onClick={startNew} className="gap-1.5 rounded-2xl">
              <Plus size={13} /> Crear producto
            </Button>
          )}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {allProducts.map(p => (
            <ProductGridCard key={p.id} product={p} canEdit={canEdit}
              onEdit={() => { setSelectedProduct(p); setView("product"); }} />
          ))}
        </div>
      )}
    </div>
  );
}
