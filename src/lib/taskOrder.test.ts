import { describe, expect, it } from "vitest";
import { planTaskMoves } from "./taskOrder";

const tasks = (list: [string, string, number][]) =>
  new Map(list.map(([id, stage, position]) => [id, { id, stage, position }]));

describe("planTaskMoves", () => {
  const t = tasks([["a", "Por hacer", 0], ["b", "Por hacer", 10], ["c", "Por hacer", 20], ["x", "En progreso", 0]]);

  it("soltar entre dos tarjetas guarda solo la movida, a mitad de camino", () => {
    expect(planTaskMoves("Por hacer", ["a", "c", "b"], "c", t)).toEqual([{ id: "c", stage: "Por hacer", position: 5 }]);
  });

  it("al final de la columna va 10 después de la última", () => {
    expect(planTaskMoves("Por hacer", ["b", "c", "a"], "a", t)).toEqual([{ id: "a", stage: "Por hacer", position: 30 }]);
  });

  it("al principio va 10 antes de la primera", () => {
    expect(planTaskMoves("Por hacer", ["c", "a", "b"], "c", t)).toEqual([{ id: "c", stage: "Por hacer", position: -10 }]);
  });

  it("a una columna vacía va a posición 0", () => {
    expect(planTaskMoves("Completado", ["a"], "a", t)).toEqual([{ id: "a", stage: "Completado", position: 0 }]);
  });

  it("a otra columna cambia de columna y se coloca entre sus vecinas", () => {
    const t2 = tasks([["a", "Por hacer", 0], ["x", "En progreso", 0], ["y", "En progreso", 10]]);
    expect(planTaskMoves("En progreso", ["x", "a", "y"], "a", t2)).toEqual([{ id: "a", stage: "En progreso", position: 5 }]);
  });

  it("si no cabe un entero entre las vecinas renumera la columna", () => {
    const t3 = tasks([["a", "Por hacer", 0], ["b", "Por hacer", 1], ["c", "Por hacer", 2]]);
    expect(planTaskMoves("Por hacer", ["a", "c", "b"], "c", t3)).toEqual([
      { id: "c", stage: "Por hacer", position: 10 },
      { id: "b", stage: "Por hacer", position: 20 },
    ]);
  });

  it("si queda donde estaba no hay nada que guardar", () => {
    expect(planTaskMoves("Por hacer", ["a", "b", "c"], "b", t)).toEqual([]);
  });
});
