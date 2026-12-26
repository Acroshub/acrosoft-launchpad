import { describe, expect, it } from "vitest";
import { lastOptimization, nextOptimization } from "./optimization";

const opt = (done_on: string, follow_up_days: number[]) => ({ id: done_on, contact_id: "a", done_on, follow_up_days });

describe("optimizaciones", () => {
  it("la última es la del día más reciente del cliente", () => {
    expect(lastOptimization([opt("2026-12-01", []), opt("2026-12-20", [])], "a")?.done_on).toBe("2026-12-20");
    expect(lastOptimization([opt("2026-12-01", [])], "b")).toBeNull();
  });

  it("la siguiente es la primera revisión que no pasó; si pasaron todas, queda atrasada", () => {
    const o = opt("2026-12-29", [7, 3]);
    expect(nextOptimization(o, "2026-12-30")).toEqual({ date: "2027-01-01", state: "upcoming" });
    expect(nextOptimization(o, "2027-01-02")).toEqual({ date: "2027-01-05", state: "upcoming" });
    expect(nextOptimization(o, "2027-01-05")).toEqual({ date: "2027-01-05", state: "today" });
    expect(nextOptimization(o, "2027-01-06")).toEqual({ date: "2027-01-05", state: "overdue" });
    expect(nextOptimization(opt("2026-12-29", []), "2026-12-30")).toBeNull();
  });
});
