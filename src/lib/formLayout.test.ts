import { describe, it, expect } from "vitest";
import { moveFieldToContainer, reorderField, containerOf, SINGLE_PAGE } from "./formLayout";

const f = (id: string, sectionId?: string) => ({ id, sectionId });
const ids = (l: { id: string }[]) => l.map((x) => x.id);

describe("containerOf", () => {
  it("sin sectionId cae en la página única", () => {
    expect(containerOf(f("a"))).toBe(SINGLE_PAGE);
    expect(containerOf(f("a", "p1"))).toBe("p1");
  });
});

describe("moveFieldToContainer", () => {
  const base = [f("a", "p1"), f("b", "p1"), f("c", "p2"), f("d", "p2")];

  it("inserta antes del campo sobre el que se suelta", () => {
    const out = moveFieldToContainer(base, "a", "p2", "d", false);
    expect(ids(out)).toEqual(["b", "c", "a", "d"]);
    expect(out.find((x) => x.id === "a")?.sectionId).toBe("p2");
  });

  it("inserta después cuando se suelta en la mitad inferior", () => {
    const out = moveFieldToContainer(base, "a", "p2", "d", true);
    expect(ids(out)).toEqual(["b", "c", "d", "a"]);
  });

  it("sin campo de referencia va al final de la página", () => {
    const out = moveFieldToContainer(base, "a", "p2", null, false);
    expect(ids(out)).toEqual(["b", "c", "d", "a"]);
    expect(out.at(-1)?.sectionId).toBe("p2");
  });

  it("a una página vacía: queda al final de la lista", () => {
    const out = moveFieldToContainer(base, "a", "p3", null, false);
    expect(ids(out)).toEqual(["b", "c", "d", "a"]);
    expect(out.at(-1)?.sectionId).toBe("p3");
  });

  it("no pierde ni duplica campos y no muta la entrada", () => {
    const copy = JSON.parse(JSON.stringify(base));
    const out = moveFieldToContainer(base, "b", "p2", "c", false);
    expect(out).toHaveLength(4);
    expect(new Set(ids(out)).size).toBe(4);
    expect(base).toEqual(copy);
  });

  it("id inexistente devuelve la misma lista", () => {
    expect(moveFieldToContainer(base, "zzz", "p2", null, false)).toBe(base);
  });

  it("hacia la página única quita el sectionId", () => {
    const out = moveFieldToContainer(base, "a", SINGLE_PAGE, null, false);
    expect(out.find((x) => x.id === "a")?.sectionId).toBeUndefined();
  });
});

describe("reorderField", () => {
  const base = [f("a"), f("b"), f("c")];
  it("baja un campo", () => expect(ids(reorderField(base, "a", "c"))).toEqual(["b", "c", "a"]));
  it("sube un campo", () => expect(ids(reorderField(base, "c", "a"))).toEqual(["c", "a", "b"]));
  it("mismo id o inexistente no cambia nada", () => {
    expect(reorderField(base, "a", "a")).toBe(base);
    expect(reorderField(base, "a", "x")).toBe(base);
  });
  it("mantiene el orden relativo dentro de cada página", () => {
    const l = [f("a", "p1"), f("x", "p2"), f("b", "p1"), f("y", "p2")];
    const out = reorderField(l, "b", "a");
    expect(ids(out.filter((i) => i.sectionId === "p1"))).toEqual(["b", "a"]);
    expect(ids(out.filter((i) => i.sectionId === "p2"))).toEqual(["x", "y"]);
  });
});
