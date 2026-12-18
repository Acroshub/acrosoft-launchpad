import { describe, expect, it } from "vitest";
import {
  contactLocation, contactTimezone, describeOffset, fromWallClock, locationKind, offsetDiffMinutes, timezoneFromLocation,
  timezoneFromPhone, toWallClock,
} from "./contactTimezone";

const MKT = "094d415d-f082-4785-b4ba-0cc3adc4a95e";
const BASIC = "c97ea091-f279-48bf-839d-c24d40ca5136";
const forms = [
  { id: MKT, fields: [{ id: "field_location", label: "Ciudad, Estado y ZIP Code" }, { id: "field_name", label: "Nombre" }] },
  { id: BASIC, fields: [{ id: "field_city", label: "City" }, { id: "field_state", label: "State" }, { id: "field_zip", label: "ZIP Code" }] },
];
const contact = (custom_fields: unknown, extra: Record<string, unknown> = {}) =>
  ({ id: "c1", user_id: "u1", name: "Lead", phone: null, custom_fields, ...extra });
const tzOf = (cf: unknown, extra?: Record<string, unknown>) => contactTimezone(contact(cf, extra), forms)?.timezone ?? null;

describe("locationKind — qué dato pide cada campo", () => {
  it.each([
    ["Ciudad, Estado y ZIP Code", "location"],
    ["Ciudad y estado donde trabajan", "location"],
    ["City", "city"], ["State", "state"], ["ZIP Code", "zip"], ["País", "country"], ["Zona que atiende", "zone"],
    ["Nombre", null], ["Estado civil", null], ["Estado del pedido", null],
  ])("«%s» → %s", (label, kind) => expect(locationKind(label)).toBe(kind));
});

describe("contactTimezone — con lo que escribieron los leads reales", () => {
  it.each([
    ["Phoenix", "America/Phoenix"],
    ["Escondido", "America/Los_Angeles"],
    ["Minneapolis", "America/Chicago"],
    ["Detroit", "America/New_York"],
    ["Taylors", "America/New_York"],
    ["Jupiter Florida 33458", "America/New_York"],
    ["Nashville Tennessee 37217", "America/Chicago"],
    ["San Francisco California", "America/Los_Angeles"],
    ["Monroe Louisiana", "America/Chicago"],
    ["Columbus Ohio", "America/New_York"],
  ])("formulario de marketing: «%s»", (location, expected) => {
    expect(tzOf({ [MKT]: { field_location: location } })).toBe(expected);
  });

  it("formulario con ciudad, estado y ZIP por separado", () => {
    const r = contactTimezone(contact({ [BASIC]: { field_city: "Pickerington ", field_state: "Ohio", field_zip: "43147" } }), forms);
    expect(r).toEqual({ timezone: "America/New_York", place: "Pickerington, Ohio, 43147", source: "form", unsure: false });
  });

  it("estado con dos zonas sin ZIP: la ciudad decide; si no hay ciudad conocida, pide confirmar", () => {
    expect(tzOf({ [MKT]: { field_location: "Pensacola Florida" } })).toBe("America/Chicago");
    expect(contactTimezone(contact({ [BASIC]: { field_state: "Florida" } }), forms)?.unsure).toBe(true);
  });

  it("países: el campo País o el país escrito en la ubicación", () => {
    expect(tzOf({ ciudad: "Santa Cruz", pais: "Bolivia" })).toBe("America/La_Paz");
    expect(tzOf({ [MKT]: { field_location: "Bogotá, Colombia" } })).toBe("America/Bogota");
    expect(tzOf({ ubicacion: "Cancún, México" })).toBe("America/Cancun");
    expect(contactTimezone(contact({ ubicacion: "Guadalajara, México" }), forms)).toMatchObject({ timezone: "America/Mexico_City", unsure: true });
  });

  it("lugares de EE. UU. con nombre de país no se confunden", () => {
    expect(tzOf({ [MKT]: { field_location: "Albuquerque New Mexico" } })).toBe("America/Denver");
    expect(tzOf({ [MKT]: { field_location: "Panama City, FL" } })).toBe("America/Chicago");
  });

  it("formulario borrado o de otra cuenta: usa los ids conocidos", () => {
    expect(tzOf({ "11111111-1111-4111-8111-111111111111": { field_city: "Houston", field_state: "TX" } })).toBe("America/Chicago");
  });

  it("no adivina con texto que no es un lugar", () => {
    expect(tzOf({ "da2a8e67-361c-4912-babd-e011664d09b8": { field_city: "OLIVERIO CAAL" } })).toBeNull();
    expect(tzOf({})).toBeNull();
    expect(tzOf({ _sms_consent: { granted_at: "x" } })).toBeNull();
  });

  it("la zona elegida a mano manda sobre todo", () => {
    expect(contactTimezone(contact({ [MKT]: { field_location: "Phoenix" } }, { timezone: "America/Lima" }), forms))
      .toEqual({ timezone: "America/Lima", place: "", source: "manual", unsure: false });
  });

  it("toma el onboarding de otra ficha con el mismo teléfono", () => {
    const appt = { id: "a", user_id: "u1", name: "Cita", phone: "+1 781 268 3755", custom_fields: {} };
    const ob = { id: "b", user_id: "u1", name: "Onb", phone: "(781) 268-3755", custom_fields: {
      "2b6d1dae-110e-4e23-9442-540210d4d03d": { "ob-city": "Columbus", "ob-state": "OH", "ob-zip": "43228" } } };
    expect(contactTimezone(appt, forms, [appt, ob])?.timezone).toBe("America/New_York");
  });

  it("sin ubicación: el teléfono, solo en países de una sola zona", () => {
    expect(contactTimezone(contact({}, { phone: "+591 71234567" }), forms)).toEqual({ timezone: "America/La_Paz", place: "Teléfono +591", source: "phone", unsure: false });
    expect(timezoneFromPhone("+1 305 555 1234")).toBeNull();
    expect(timezoneFromPhone("+52 55 1234 5678")).toBeNull();
    expect(timezoneFromPhone("5712345678")).toBeNull(); // 10 dígitos sin «+»: puede ser de EE. UU. (571 = Virginia)
    expect(timezoneFromPhone("+1 809 555 1234")?.timezone).toBe("America/Santo_Domingo");
  });
});

describe("campos sueltos importados", () => {
  it("reconoce claves como ciudad / estado", () => {
    expect(contactLocation({ custom_fields: { ciudad: "Dallas", nombre_mascota: "Toby" } }, [])).toEqual({ city: "Dallas" });
    expect(timezoneFromLocation({ city: "Dallas" })?.timezone).toBe("America/Chicago");
  });
});

describe("horas de pared", () => {
  it("ida y vuelta en otra zona, también con horario de verano", () => {
    const d = fromWallClock("2026-07-01T09:30", "America/New_York")!;
    expect(d.toISOString()).toBe("2026-07-01T13:30:00.000Z");
    expect(toWallClock(d, "America/New_York")).toBe("2026-07-01T09:30");
    expect(toWallClock(d, "America/La_Paz")).toBe("2026-07-01T09:30");
    expect(fromWallClock("2026-12-18T09:30", "America/New_York")!.toISOString()).toBe("2026-12-18T14:30:00.000Z");
    expect(fromWallClock("basura", "America/New_York")).toBeNull();
  });

  it("diferencia de horas", () => {
    const winter = new Date("2026-12-18T15:00:00Z");
    expect(offsetDiffMinutes("America/New_York", "America/La_Paz", winter)).toBe(-60);
    expect(offsetDiffMinutes("America/La_Paz", "America/La_Paz", winter)).toBe(0);
    expect(describeOffset(-60)).toBe("1 h menos que tú");
    expect(describeOffset(150)).toBe("2 h 30 min más que tú");
    expect(describeOffset(0)).toBe("Misma hora que tú");
  });
});
