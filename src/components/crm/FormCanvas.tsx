import { useState } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor,
  closestCenter, pointerWithin, rectIntersection, useDroppable, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent, type DragOverEvent, type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Plus, Trash2, GripVertical, Settings, ChevronUp, ChevronDown, ChevronLeft, ChevronRight,
  ArrowRight, Check, CheckSquare, Phone, Upload, GitBranch,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useServices } from "@/hooks/useCrmData";
import { SINGLE_PAGE, containerOf, moveFieldToContainer, reorderField } from "@/lib/formLayout";
import type { FormField, FormSection } from "./CrmForms";

// ─── Vista previa de un campo (igual que en el formulario final, pero sin interacción) ───────────

const PreviewLabel = ({ field }: { field: FormField }) => (
  <>
    <div className="text-sm font-semibold text-foreground flex items-center gap-1">
      {field.label || <span className="text-muted-foreground/50 italic font-normal">Sin nombre</span>}
      {field.required && <span className="text-destructive font-bold ml-0.5">*</span>}
    </div>
    {field.helpText && <p className="text-xs text-muted-foreground leading-snug">{field.helpText}</p>}
  </>
);

const FakeInput = ({ children, className }: { children?: React.ReactNode; className?: string }) => (
  <div className={cn("w-full h-11 rounded-xl border border-input bg-background px-3 flex items-center text-sm text-muted-foreground/60 mt-1", className)}>
    {children}
  </div>
);

const ServicesPreview = ({ field }: { field: FormField }) => {
  const { data: services = [] } = useServices();
  const allowed = field.allowedServiceIds ?? [];
  const list = (allowed.length ? services.filter((s) => allowed.includes(s.id)) : services).slice(0, 4);
  return (
    <div className="space-y-1.5">
      <PreviewLabel field={field} />
      {list.length === 0 ? (
        <div className="mt-1 rounded-xl border-2 border-dashed border-border px-4 py-4 text-xs text-muted-foreground text-center">
          Selector de servicios
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3 mt-1">
          {list.map((s) => (
            <div key={s.id} className="px-4 py-3 rounded-xl border-2 border-border bg-card text-sm font-medium flex items-center justify-between gap-2">
              <span className="truncate">{s.name}</span>
              <span className="text-xs text-muted-foreground shrink-0">${s.price}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const DAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

export const FieldPreview = ({ field }: { field: FormField }) => {
  if (field.type === "heading") {
    return (
      <div className="pt-2 pb-1 border-b border-border/50">
        <h3 className="text-sm font-bold text-foreground">
          {field.label || <span className="text-muted-foreground/50 italic font-normal">Título sin nombre</span>}
        </h3>
      </div>
    );
  }
  if (field.type === "services") return <ServicesPreview field={field} />;

  if (field.type === "repeatable") {
    const subs = field.subFields ?? [];
    return (
      <div className="space-y-1.5">
        <PreviewLabel field={field} />
        <div className="mt-1 rounded-2xl border border-border/70 bg-secondary/20 p-4 space-y-3">
          {subs.length === 0 && <p className="text-xs text-muted-foreground">Grupo sin campos todavía.</p>}
          {subs.map((sf) => (
            <div key={sf.id} className="space-y-1">
              <div className="text-xs font-semibold text-foreground">{sf.label}</div>
              {sf.type === "checkbox"
                ? <div className="h-4 w-4 rounded border border-input bg-background" />
                : <FakeInput className={cn("h-10 mt-0", sf.type === "textarea" && "h-16 items-start pt-2")} />}
            </div>
          ))}
          <div className="text-xs font-semibold text-primary flex items-center gap-1">
            <Plus size={12} /> Añadir otro (máx. {field.maxItems ?? 3})
          </div>
        </div>
      </div>
    );
  }

  if (field.type === "schedule") {
    return (
      <div className="space-y-1.5">
        <PreviewLabel field={field} />
        <div className="mt-1 rounded-2xl border border-border/70 divide-y divide-border/50 overflow-hidden">
          {DAYS.map((d, i) => (
            <div key={d} className="flex items-center gap-3 px-4 py-2 text-xs">
              <span className="w-8 font-semibold text-foreground">{d}</span>
              {i < 5
                ? <span className="text-muted-foreground">9:00 am – 6:00 pm</span>
                : <span className="text-muted-foreground/50">Cerrado</span>}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (field.type === "color") {
    return (
      <div className="space-y-1.5">
        <PreviewLabel field={field} />
        <div className="flex items-center gap-3 mt-1">
          <div className="w-12 h-10 rounded-lg border border-input p-0.5"><div className="w-full h-full rounded-md bg-[#2563EB]" /></div>
          <FakeInput className="w-36 h-10 mt-0 font-mono">#2563EB</FakeInput>
        </div>
      </div>
    );
  }

  if (field.type === "select") {
    return (
      <div className="space-y-1.5">
        <PreviewLabel field={field} />
        <FakeInput className="justify-between pr-3">
          <span>{field.placeholder || "Selecciona una opción"}</span>
          <ChevronDown size={14} />
        </FakeInput>
        {field.multiSelect && <p className="text-[11px] text-muted-foreground">Permite elegir varias opciones.</p>}
      </div>
    );
  }

  if (field.type === "radio") {
    const opts = (field.options ?? []).filter(Boolean);
    return (
      <div className="space-y-1.5">
        <PreviewLabel field={field} />
        <div className={cn("grid gap-3 mt-1", field.compact ? "grid-cols-3" : "sm:grid-cols-2")}>
          {(opts.length ? opts : ["Opción 1", "Opción 2"]).map((o) => (
            <div key={o} className="px-4 py-3 rounded-xl border-2 border-border bg-card text-sm font-medium">{o}</div>
          ))}
        </div>
      </div>
    );
  }

  if (field.type === "checkbox") {
    return (
      <div className="space-y-1.5">
        <PreviewLabel field={field} />
        <div className="flex items-center gap-3 mt-1">
          <div className="h-4 w-4 rounded border border-input bg-background" />
          <span className="text-sm text-muted-foreground">{field.placeholder || "Sí"}</span>
        </div>
      </div>
    );
  }

  if (field.type === "file") {
    return (
      <div className="space-y-1.5">
        <PreviewLabel field={field} />
        <div className="mt-1 rounded-xl border-2 border-dashed border-border px-4 py-6 flex flex-col items-center gap-1.5 text-muted-foreground">
          <Upload size={18} />
          <span className="text-xs">Toca para subir un archivo</span>
        </div>
      </div>
    );
  }

  if (field.type === "textarea") {
    return (
      <div className="space-y-1.5">
        <PreviewLabel field={field} />
        <FakeInput className="h-24 items-start pt-2.5">{field.placeholder}</FakeInput>
      </div>
    );
  }

  if (field.type === "phone") {
    return (
      <div className="space-y-1.5">
        <PreviewLabel field={field} />
        <div className="flex gap-2">
          <FakeInput className="w-24 shrink-0 gap-1.5"><Phone size={13} /> {field.defaultDial ? `+${field.defaultDial.replace(/^\+/, "")}` : "+1"}</FakeInput>
          <FakeInput>{field.placeholder}</FakeInput>
        </div>
      </div>
    );
  }

  // text, email, url, number, address, date, time
  const fallback: Record<string, string> = {
    date: "dd/mm/aaaa", time: "--:--",
  };
  return (
    <div className="space-y-1.5">
      <PreviewLabel field={field} />
      <FakeInput>{field.placeholder || fallback[field.type]}</FakeInput>
    </div>
  );
};

// ─── Bloque de campo: arrastrable + botón de configuración ───────────────────────────────────────

const SortableFieldBlock = ({
  field, selected, typeLabel, onSelect,
}: {
  field: FormField;
  selected: boolean;
  typeLabel: string;
  onSelect: () => void;
}) => {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: field.id });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      onClick={onSelect}
      data-testid={`field-block-${field.id}`}
      className={cn(
        "group/field relative -mx-3 px-3 py-3 rounded-2xl border border-transparent cursor-pointer transition-colors",
        "hover:border-primary/30 hover:bg-primary/[0.03]",
        selected && "border-primary/60 bg-primary/[0.04] ring-2 ring-primary/15",
        isDragging && "opacity-30",
      )}
    >
      <div className="pointer-events-none select-none" aria-hidden="true">
        <FieldPreview field={field} />
      </div>

      <div
        className={cn(
          "absolute -top-3 right-3 z-10 flex items-center gap-0.5 rounded-lg border bg-card shadow-sm px-1 py-0.5 transition-opacity",
          selected ? "opacity-100" : "md:opacity-0 md:group-hover/field:opacity-100 md:focus-within:opacity-100",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {field.showIf && (
          <span title="Campo condicional: solo aparece según otra respuesta" className="p-1 text-muted-foreground">
            <GitBranch size={12} />
          </span>
        )}
        <span className="text-[10px] font-medium text-muted-foreground px-1.5 hidden sm:inline">{typeLabel}</span>
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          title="Arrastrar para mover"
          aria-label={`Mover ${field.label}`}
          className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary cursor-grab active:cursor-grabbing touch-none"
        >
          <GripVertical size={14} />
        </button>
        <button
          type="button"
          onClick={onSelect}
          title="Configurar campo"
          aria-label={`Configurar ${field.label}`}
          className={cn(
            "p-1.5 rounded-md transition-colors",
            selected ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground hover:bg-secondary",
          )}
        >
          <Settings size={14} />
        </button>
      </div>
    </div>
  );
};

// ─── Página (hoja) ───────────────────────────────────────────────────────────────────────────────

const PageDropArea = ({ containerId, children, empty }: { containerId: string; children: React.ReactNode; empty: boolean }) => {
  const { setNodeRef, isOver } = useDroppable({ id: `page:${containerId}` });
  return (
    <div ref={setNodeRef} className={cn("space-y-3 min-h-[3rem] rounded-2xl transition-colors", isOver && empty && "bg-primary/5")}>
      {children}
    </div>
  );
};

const AddFieldButton = ({ onClick }: { onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full flex items-center justify-center gap-2 border-2 border-dashed border-border rounded-2xl py-3.5 text-sm text-muted-foreground hover:text-foreground hover:border-primary/40 hover:bg-primary/5 transition-all"
  >
    <Plus size={15} /> Añadir campo
  </button>
);

/** Pie de la hoja: términos (si toca) + botones de navegación, igual que en el formulario final. */
const SheetFooter = ({
  total, index, isSubmitPage, submitLabel,
}: { total: number; index: number; isSubmitPage: boolean; submitLabel: string }) => (
  <div className="pointer-events-none select-none" aria-hidden="true">
    {isSubmitPage && (
      <div className="mt-8 pt-6 border-t border-border/30 flex items-start gap-3">
        <div className="mt-0.5 w-5 h-5 rounded border-2 border-border flex-none" />
        <span className="text-sm text-muted-foreground leading-snug">
          Acepto los <span className="text-primary underline underline-offset-2">términos y políticas de privacidad</span>
        </span>
      </div>
    )}
    <div className="flex items-center justify-between mt-10 pt-6 border-t border-border/50">
      {total > 1 ? (
        <Button variant="ghost" tabIndex={-1} disabled={index === 0} className="rounded-xl h-11 px-5 font-bold text-muted-foreground">
          <ChevronLeft size={18} className="mr-2" /> Anterior
        </Button>
      ) : <div />}
      <Button tabIndex={-1} className="rounded-xl h-11 px-7 font-black shadow-lg">
        {isSubmitPage ? <>{submitLabel || "Enviar"} <ArrowRight size={18} className="ml-2" /></> : <>Continuar <ChevronRight size={18} className="ml-2" /></>}
      </Button>
    </div>
  </div>
);

const Stepper = ({ index, total }: { index: number; total: number }) => (
  <div className="mb-6 pointer-events-none select-none" aria-hidden="true">
    <div className="flex items-center justify-between mb-2.5">
      <span className="text-[10px] font-bold uppercase tracking-widest text-primary">Paso {index + 1} de {total}</span>
      <span className="text-[11px] font-bold text-muted-foreground">{Math.round(((index + 1) / total) * 100)}% completado</span>
    </div>
    <div className="flex items-center gap-1.5 h-1.5">
      {Array.from({ length: total }).map((_, i) => (
        <div key={i} className={cn("h-full flex-1 rounded-full", i <= index ? "bg-primary" : "bg-muted-foreground/10")} />
      ))}
    </div>
  </div>
);

// ─── Lienzo ──────────────────────────────────────────────────────────────────────────────────────

export interface FormCanvasProps {
  fields: FormField[];
  sections: FormSection[];
  multiPage: boolean;
  submitLabel: string;
  confirmationMessage: string;
  selectedFieldId: string | null;
  typeLabel: (type: FormField["type"]) => string;
  onSelectField: (id: string) => void;
  onReorder: (fields: FormField[]) => void;
  onAddField: (sectionId?: string) => void;
  onRenameSection: (id: string, name: string) => void;
  onChangeSubtitle: (id: string, subtitle: string) => void;
  onMoveSection: (id: string, dir: -1 | 1) => void;
  onRequestDeleteSection: (id: string) => void;
  onAddSection: () => void;
  onAddConfirmation: () => void;
  onChangeConfirmationMessage: (v: string) => void;
}

// Prefiere soltar sobre un campo; si el puntero solo está sobre la página, usa la página.
const collisionDetection: CollisionDetection = (args) => {
  const pointer = pointerWithin(args);
  const hits = pointer.length ? pointer : rectIntersection(args);
  const items = hits.filter((h) => !String(h.id).startsWith("page:"));
  if (items.length) return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => items.some((i) => i.id === c.id)) });
  return hits;
};

const FormCanvas = (p: FormCanvasProps) => {
  const [dragFields, setDragFields] = useState<FormField[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const shown = dragFields ?? p.fields;
  const activeField = activeId ? shown.find((f) => f.id === activeId) : undefined;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const pageKeyOf = (id: string): string | null => {
    const s = String(id);
    if (s.startsWith("page:")) return s.slice(5);
    const f = shown.find((x) => x.id === s);
    return f ? (p.multiPage ? containerOf(f) : SINGLE_PAGE) : null;
  };

  const onDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id));

  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over || !p.multiPage) return;
    const from = pageKeyOf(String(active.id));
    const to = pageKeyOf(String(over.id));
    if (!from || !to || from === to) return;
    const overIsField = !String(over.id).startsWith("page:");
    const activeRect = active.rect.current.translated;
    const placeAfter = overIsField && !!activeRect && activeRect.top > over.rect.top + over.rect.height / 2;
    setDragFields((prev) => moveFieldToContainer(prev ?? p.fields, String(active.id), to, overIsField ? String(over.id) : null, placeAfter));
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    let next = shown;
    if (over && String(over.id) !== String(active.id) && !String(over.id).startsWith("page:")) {
      if (pageKeyOf(String(active.id)) === pageKeyOf(String(over.id))) next = reorderField(shown, String(active.id), String(over.id));
    }
    setDragFields(null);
    setActiveId(null);
    if (next !== p.fields) p.onReorder(next);
  };

  const onDragCancel = () => { setDragFields(null); setActiveId(null); };

  const pages: { key: string; section?: FormSection }[] = p.multiPage
    ? p.sections.map((s) => ({ key: s.id, section: s }))
    : [{ key: SINGLE_PAGE }];
  const confirmSection = p.sections.find((s) => s.isConfirmation);
  const realPages = p.sections.filter((s) => !s.isConfirmation);

  const renderFields = (key: string) => {
    const list = shown.filter((f) => (p.multiPage ? containerOf(f) : SINGLE_PAGE) === key);
    return (
      <SortableContext items={list.map((f) => f.id)} strategy={verticalListSortingStrategy}>
        <PageDropArea containerId={key} empty={list.length === 0}>
          {list.length === 0 && (
            <p className="text-xs text-muted-foreground text-center py-4">Página vacía. Añade un campo o arrastra uno hasta aquí.</p>
          )}
          {list.map((f) => (
            <SortableFieldBlock
              key={f.id}
              field={f}
              selected={p.selectedFieldId === f.id}
              typeLabel={p.typeLabel(f.type)}
              onSelect={() => p.onSelectField(f.id)}
            />
          ))}
        </PageDropArea>
        <div className="mt-4"><AddFieldButton onClick={() => p.onAddField(p.multiPage ? key : undefined)} /></div>
      </SortableContext>
    );
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={onDragCancel}
    >
      <div className="rounded-3xl bg-muted/50 border border-border/60 p-3 sm:p-6 md:p-8 space-y-8">
        {pages.map(({ key, section }, idx) => {
          const total = pages.length;
          const isConfirm = !!section?.isConfirmation;
          const isSubmitPage = !p.multiPage || isConfirm || (!confirmSection && idx === total - 1);
          const sectionFieldsLocked = section ? p.fields.some((f) => f.sectionId === section.id && f.locked) : false;
          return (
            <div key={key} className="max-w-2xl mx-auto w-full">
              {/* Barra de la página (fuera de la hoja, como la etiqueta de una página de Word) */}
              {p.multiPage && section && (
                <div className="flex items-center gap-2 mb-2 px-1">
                  <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider flex-1">
                    Página {idx + 1} de {total}{isConfirm ? " · Confirmación" : ""}
                  </span>
                  {!isConfirm && (
                    <>
                      <button
                        type="button" title="Mover página arriba" disabled={idx === 0}
                        onClick={() => p.onMoveSection(section.id, -1)}
                        className="p-1.5 rounded-lg text-muted-foreground hover:bg-card disabled:opacity-20 transition-colors"
                      ><ChevronUp size={14} /></button>
                      <button
                        type="button" title="Mover página abajo" disabled={idx === realPages.length - 1}
                        onClick={() => p.onMoveSection(section.id, 1)}
                        className="p-1.5 rounded-lg text-muted-foreground hover:bg-card disabled:opacity-20 transition-colors"
                      ><ChevronDown size={14} /></button>
                    </>
                  )}
                  {sectionFieldsLocked ? (
                    <span title="Esta página contiene campos obligatorios del sistema (Nombre y Correo) y no puede eliminarse." className="p-1.5 text-muted-foreground/25 cursor-not-allowed">
                      <Trash2 size={14} />
                    </span>
                  ) : (
                    <button
                      type="button" title="Eliminar página"
                      onClick={() => p.onRequestDeleteSection(section.id)}
                      className="p-1.5 rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                    ><Trash2 size={14} /></button>
                  )}
                </div>
              )}

              {/* La hoja */}
              <div className="bg-card border border-border/60 rounded-3xl p-6 sm:p-8 md:p-10 shadow-xl shadow-foreground/5">
                {p.multiPage && total > 1 && <Stepper index={idx} total={total} />}

                {section && (
                  <div className="mb-8">
                    {isConfirm ? (
                      <h2 className="text-xl font-bold text-foreground tracking-tight">{section.name}</h2>
                    ) : (
                      <>
                        <input
                          value={section.name}
                          onChange={(e) => p.onRenameSection(section.id, e.target.value)}
                          placeholder="Título de la página"
                          aria-label="Título de la página"
                          className="w-full text-xl font-bold text-foreground tracking-tight bg-transparent rounded-lg px-2 -mx-2 py-0.5 border border-transparent outline-none hover:bg-secondary/50 focus:bg-secondary/50 focus:border-primary/30 placeholder:text-muted-foreground/40"
                        />
                        <input
                          value={section.subtitle ?? ""}
                          onChange={(e) => p.onChangeSubtitle(section.id, e.target.value)}
                          placeholder="Descripción de la página (opcional)"
                          aria-label="Descripción de la página"
                          className="w-full mt-1.5 text-base md:text-sm text-muted-foreground leading-relaxed bg-transparent rounded-lg px-2 -mx-2 py-0.5 border border-transparent outline-none hover:bg-secondary/50 focus:bg-secondary/50 focus:border-primary/30 placeholder:text-muted-foreground/40"
                        />
                      </>
                    )}
                  </div>
                )}

                {isConfirm ? (
                  <div className="space-y-6">
                    <div className="bg-primary/5 border border-primary/20 rounded-2xl p-5">
                      <textarea
                        value={p.confirmationMessage}
                        onChange={(e) => p.onChangeConfirmationMessage(e.target.value)}
                        rows={3}
                        aria-label="Mensaje antes de enviar"
                        placeholder="Mensaje antes de enviar (opcional). Ej: Al confirmar, nuestro equipo comenzará a trabajar en tu proyecto."
                        className="w-full bg-transparent text-base md:text-sm text-muted-foreground leading-relaxed resize-none outline-none placeholder:text-muted-foreground/50"
                      />
                    </div>
                    <div className="space-y-4 pointer-events-none select-none" aria-hidden="true">
                      {realPages.map((s) => {
                        const fs = p.fields.filter((f) => f.sectionId === s.id && f.type !== "heading");
                        if (fs.length === 0) return null;
                        return (
                          <div key={s.id} className="bg-secondary/20 rounded-2xl border border-secondary/50 overflow-hidden">
                            <div className="flex items-center gap-2 px-5 py-3 bg-secondary/10">
                              <Check size={14} className="text-primary" />
                              <h3 className="text-sm font-bold">{s.name}</h3>
                            </div>
                            <div className="p-4 flex flex-wrap gap-2">
                              {fs.map((f) => (
                                <span key={f.id} className="bg-background border border-border/50 text-xs font-medium px-3 py-1 rounded-full text-muted-foreground">
                                  {f.label}: —
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-0">{renderFields(key)}</div>
                )}

                <SheetFooter total={total} index={idx} isSubmitPage={isSubmitPage} submitLabel={p.submitLabel} />
              </div>
            </div>
          );
        })}

        {p.multiPage && (
          <div className="max-w-2xl mx-auto w-full flex gap-3">
            <button
              type="button"
              onClick={p.onAddSection}
              className="flex-1 flex items-center justify-center gap-2 border-2 border-dashed border-primary/30 rounded-2xl py-4 text-sm text-primary font-medium hover:bg-primary/5 transition-all"
            >
              <Plus size={15} /> Añadir página
            </button>
            {!confirmSection && (
              <button
                type="button"
                onClick={p.onAddConfirmation}
                className="flex items-center justify-center gap-2 border-2 border-dashed border-amber-400/50 rounded-2xl py-4 px-5 text-sm text-amber-600 dark:text-amber-400 font-medium hover:bg-amber-50 dark:hover:bg-amber-950/20 transition-all"
              >
                <CheckSquare size={15} /> Página de confirmación
              </button>
            )}
          </div>
        )}
      </div>

      <DragOverlay dropAnimation={{ duration: 180 }}>
        {activeField && (
          <div className="rounded-2xl border border-primary/50 bg-card shadow-2xl px-4 py-3 pointer-events-none">
            <FieldPreview field={activeField} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
};

export default FormCanvas;
