import { describe, expect, it } from "vitest";
import { guessUsTimezone, US_TIMEZONES } from "./usTimezone";

const tz = (location: Parameters<typeof guessUsTimezone>[0]) => guessUsTimezone(location)?.timezone ?? null;

describe("guessUsTimezone — zona del negocio según «Onboarding Acros»", () => {
  it("GH Tree Services (envío sin dirección): sale de la zona que atiende", () => {
    expect(guessUsTimezone({
      zone: "Boxford Massachusetts Ipswich Massachusetts Denver’s mass Whalpole mass 40 millas alrededor ",
    })).toEqual({ timezone: "America/New_York", reason: "Zona que atiende: Massachusetts", unsure: false });
  });

  it("envío completo: Estado con espacios y ZIP", () => {
    expect(guessUsTimezone({ state: "California ", zip: "94804", zone: "Oakland California Richmond" }))
      .toEqual({ timezone: "America/Los_Angeles", reason: "Estado: California", unsure: false });
  });

  it.each([
    ["CA", "America/Los_Angeles"],
    ["tx", "America/Chicago"],
    ["N.Y.", "America/New_York"],
    ["Nueva Jersey", "America/New_York"],
    ["Carolina del Norte", "America/New_York"],
    ["Nuevo México", "America/Denver"],
    ["Arizona", "America/Phoenix"],
    ["Washington", "America/Los_Angeles"],
    ["Washington D.C.", "America/New_York"],
    ["West Virginia", "America/New_York"],
    ["Houston, TX", "America/Chicago"],
    ["Mass", "America/New_York"],
    ["Hawái", "Pacific/Honolulu"],
  ])("entiende el estado escrito como «%s»", (state, expected) => {
    expect(tz({ state })).toBe(expected);
  });

  it("sin Estado legible usa el ZIP, también si lo escribió en el campo Estado", () => {
    expect(guessUsTimezone({ state: "??", zip: "77002-1234" })).toMatchObject({ timezone: "America/Chicago", reason: "ZIP: Texas" });
    expect(tz({ state: "07030" })).toBe("America/New_York");
  });

  it("en estados con dos zonas el ZIP decide", () => {
    expect(tz({ state: "Texas", zip: "79901" })).toBe("America/Denver");
    expect(tz({ state: "FL", zip: "32501" })).toBe("America/Chicago");
    expect(tz({ state: "Tennessee", zip: "37902" })).toBe("America/New_York");
    expect(tz({ state: "Tennessee", zip: "37203" })).toBe("America/Chicago");
  });

  it("en estados con dos zonas sin ZIP pide confirmar", () => {
    expect(guessUsTimezone({ state: "Florida" })).toMatchObject({ timezone: "America/New_York", unsure: true });
    expect(guessUsTimezone({ state: "Florida", zip: "33101" })).toMatchObject({ unsure: false });
  });

  it("un ZIP de otro estado no cambia el Estado escrito", () => {
    expect(tz({ state: "California", zip: "10001" })).toBe("America/Los_Angeles");
  });

  it("no adivina: sin datos, fuera de EE. UU. o con zonas mezcladas", () => {
    expect(tz(null)).toBeNull();
    expect(tz({})).toBeNull();
    expect(tz({ state: "Santa Cruz", zone: "Todo el centro" })).toBeNull();
    expect(tz({ zone: "20 millas alrededor de la ciudad, mas o menos" })).toBeNull();
    expect(tz({ zone: "California y Texas" })).toBeNull();
  });

  it("toda zona que devuelve se puede elegir en la lista", () => {
    const values = US_TIMEZONES.map((z) => z.value);
    for (let n = 0; n < 1000; n++) {
      const guess = tz({ zip: String(n).padStart(3, "0") + "01" });
      if (guess) expect(values).toContain(guess);
    }
  });
});
