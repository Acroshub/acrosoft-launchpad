// Edición inmutable del árbol de pasos de una automatización (editor de Automatizaciones).
// Una «lista» se identifica por la ruta hasta ella: [] es la raíz; [2, "yes"] es la rama Sí del tercer paso.
import type { Step, StepPath } from "../../supabase/functions/_shared/automation-core";

export type ListPath = StepPath;

export const newId = () => Math.random().toString(36).slice(2, 10);

export function getList(steps: Step[], listPath: ListPath): Step[] {
  if (!listPath.length) return steps;
  const [i, branch, ...rest] = listPath;
  const s = steps[i as number];
  if (!s || s.type !== "condition" || (branch !== "yes" && branch !== "no")) return [];
  return getList(s[branch], rest);
}

function mapList(steps: Step[], listPath: ListPath, fn: (list: Step[]) => Step[]): Step[] {
  if (!listPath.length) return fn(steps);
  const [i, branch, ...rest] = listPath;
  return steps.map((s, idx) =>
    idx === i && s.type === "condition" && (branch === "yes" || branch === "no")
      ? { ...s, [branch]: mapList(s[branch], rest, fn) }
      : s,
  );
}

/** Inserta un paso. Una condición en medio de una lista se lleva los pasos siguientes a su rama Sí. */
export function insertStep(steps: Step[], listPath: ListPath, index: number, step: Step): Step[] {
  return mapList(steps, listPath, (list) => {
    if (step.type === "condition") {
      return [...list.slice(0, index), { ...step, yes: [...step.yes, ...list.slice(index)] }];
    }
    return [...list.slice(0, index), step, ...list.slice(index)];
  });
}

/** Quita el paso de la ruta (si es una condición, se van también sus ramas). */
export function removeStep(steps: Step[], path: StepPath): Step[] {
  const listPath = path.slice(0, -1);
  const index = path[path.length - 1] as number;
  return mapList(steps, listPath, (list) => list.filter((_, i) => i !== index));
}

export function updateStep(steps: Step[], path: StepPath, next: Step): Step[] {
  const listPath = path.slice(0, -1);
  const index = path[path.length - 1] as number;
  return mapList(steps, listPath, (list) => list.map((s, i) => (i === index ? next : s)));
}

/** Cuántos pasos hay dentro de las ramas de una condición (para avisar antes de borrarla). */
export function nestedCount(step: Step): number {
  if (step.type !== "condition") return 0;
  const count = (l: Step[]): number => l.reduce((n, s) => n + 1 + nestedCount(s), 0);
  return count(step.yes) + count(step.no);
}

export function newStep(type: Step["type"]): Step {
  const id = newId();
  switch (type) {
    case "push": return { id, type, to: ["superadmin"], title: "", body: "", url: "" };
    case "email": return { id, type, to: "contact", subject: "", body: "" };
    case "whatsapp": return { id, type, to: "contact", mode: "template", template_vars: [] };
    case "sms": return { id, type, to: "contact", text: "" };
    case "wait": return { id, type, mode: "duration", amount: 1, unit: "hours" };
    case "condition": return { id, type, match: "all", rules: [{ field: "contacto.email", op: "not_empty" }], yes: [], no: [] };
  }
}

/** Copia con ids nuevos (para duplicar automatizaciones). */
export function cloneSteps(steps: Step[]): Step[] {
  return steps.map((s) =>
    s.type === "condition"
      ? { ...s, id: newId(), yes: cloneSteps(s.yes), no: cloneSteps(s.no) }
      : { ...s, id: newId() },
  );
}
