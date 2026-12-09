import { describe, it, expect } from "vitest";
import { getList, insertStep, removeStep, updateStep, nestedCount, newStep, cloneSteps } from "./automationTree";
import type { Step } from "../../supabase/functions/_shared/automation-core";

const push = (id: string): Step => ({ id, type: "push", to: ["superadmin"], title: id, body: "" });
const cond = (id: string, yes: Step[] = [], no: Step[] = []): Step => ({ id, type: "condition", match: "all", rules: [], yes, no });
const ids = (l: Step[]) => l.map((s) => s.id);

describe("árbol de pasos", () => {
  const base: Step[] = [push("a"), cond("c", [push("y1")], [push("n1")])];

  it("lee listas anidadas", () => {
    expect(ids(getList(base, []))).toEqual(["a", "c"]);
    expect(ids(getList(base, [1, "no"]))).toEqual(["n1"]);
    expect(getList(base, [0, "yes"])).toEqual([]);
  });

  it("inserta en la raíz y dentro de una rama", () => {
    expect(ids(insertStep(base, [], 0, push("x")))).toEqual(["x", "a", "c"]);
    const out = insertStep(base, [1, "yes"], 1, push("y2"));
    expect(ids(getList(out, [1, "yes"]))).toEqual(["y1", "y2"]);
    expect(ids(getList(base, [1, "yes"]))).toEqual(["y1"]); // no muta
  });

  it("una condición en medio se lleva lo que sigue a su rama Sí", () => {
    const out = insertStep([push("a"), push("b"), push("c")], [], 1, cond("k"));
    expect(ids(out)).toEqual(["a", "k"]);
    expect(ids(getList(out, [1, "yes"]))).toEqual(["b", "c"]);
  });

  it("quita y reemplaza pasos anidados", () => {
    expect(ids(getList(removeStep(base, [1, "yes", 0]), [1, "yes"]))).toEqual([]);
    expect(ids(removeStep(base, [1]))).toEqual(["a"]);
    const out = updateStep(base, [1, "no", 0], push("n2"));
    expect(ids(getList(out, [1, "no"]))).toEqual(["n2"]);
  });

  it("cuenta pasos anidados", () => {
    expect(nestedCount(cond("c", [push("a"), cond("d", [push("b")])], [push("c")]))).toBe(4);
    expect(nestedCount(push("a"))).toBe(0);
  });

  it("crea pasos por defecto y clona con ids nuevos", () => {
    expect(newStep("wait")).toMatchObject({ type: "wait", mode: "duration", amount: 1, unit: "hours" });
    const c = cloneSteps(base);
    expect(c[1].id).not.toBe("c");
    expect(getList(c, [1, "yes"])[0].id).not.toBe("y1");
  });
});
