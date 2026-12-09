import { describe, expect, it } from "vitest";
import { AMERICA_TIMEZONES, americaTimezones, browserAmericaTimezone } from "./timezones";

describe("zonas horarias", () => {
  it("solo ofrece zonas de América", () => {
    expect(AMERICA_TIMEZONES.length).toBeGreaterThan(20);
    expect(AMERICA_TIMEZONES.every((tz) => tz.startsWith("America/"))).toBe(true);
    expect(AMERICA_TIMEZONES).toContain("America/New_York");
    expect(AMERICA_TIMEZONES).toContain("America/La_Paz");
    expect(AMERICA_TIMEZONES).not.toContain("Europe/Madrid");
  });

  it("conserva un valor actual de otro continente sin repetir los demás", () => {
    const list = americaTimezones("Europe/Madrid");
    expect(list[0]).toBe("Europe/Madrid");
    expect(list.filter((tz) => !tz.startsWith("America/"))).toEqual(["Europe/Madrid"]);
    expect(americaTimezones("America/Lima")).toBe(AMERICA_TIMEZONES);
    expect(americaTimezones(null)).toBe(AMERICA_TIMEZONES);
  });

  it("la zona por defecto del navegador siempre es de América", () => {
    expect(browserAmericaTimezone().startsWith("America/")).toBe(true);
  });
});
