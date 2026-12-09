// Lógica pura del arrastre de campos en el editor de formularios (lienzo tipo página).
// `fields` es una lista plana: el orden dentro de cada página es el orden relativo en la lista.

export const SINGLE_PAGE = "__single__";

export interface LayoutField {
  id: string;
  sectionId?: string;
}

/** Página (contenedor) a la que pertenece un campo. Con "Todo en uno" todos caen en SINGLE_PAGE. */
export const containerOf = (f: LayoutField): string => f.sectionId ?? SINGLE_PAGE;

/** Mueve `activeId` a otra página, justo antes/después de `overId` (o al final de la página si no hay `overId`). */
export function moveFieldToContainer<T extends LayoutField>(
  fields: T[],
  activeId: string,
  toContainer: string,
  overId: string | null,
  placeAfter: boolean,
): T[] {
  const active = fields.find((f) => f.id === activeId);
  if (!active) return fields;
  const rest = fields.filter((f) => f.id !== activeId);
  const moved = { ...active, sectionId: toContainer === SINGLE_PAGE ? undefined : toContainer } as T;

  let index = -1;
  if (overId) {
    const overIndex = rest.findIndex((f) => f.id === overId);
    if (overIndex >= 0) index = overIndex + (placeAfter ? 1 : 0);
  }
  if (index < 0) {
    let last = -1;
    rest.forEach((f, i) => { if (containerOf(f) === toContainer) last = i; });
    index = last >= 0 ? last + 1 : rest.length;
  }
  return [...rest.slice(0, index), moved, ...rest.slice(index)];
}

/** Reordena dentro de la misma página: `activeId` pasa a ocupar el lugar de `overId`. */
export function reorderField<T extends LayoutField>(fields: T[], activeId: string, overId: string): T[] {
  const from = fields.findIndex((f) => f.id === activeId);
  const to = fields.findIndex((f) => f.id === overId);
  if (from < 0 || to < 0 || from === to) return fields;
  const next = [...fields];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
