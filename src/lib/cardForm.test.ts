import { describe, expect, it } from "vitest";
import {
  buildCardBody, cardDaysLeft, cardState, cvvLength, detectBrand, formatCardNumber, formatExpiry, isExpired, luhnOk, parseExpiry, validateCardForm,
  type CardFormValues,
} from "./cardForm";

// Números de prueba públicos (no son tarjetas reales).
const NOW = new Date(2026, 11, 17); // 17 dic 2026
const ok: CardFormValues = { holder: "ANA PEREZ", number: "4242 4242 4242 4242", expiry: "08/28", cvv: "123", zip: "33101", phone: "" };

describe("formato", () => {
  it("agrupa el número y limita el largo según la marca", () => {
    expect(formatCardNumber("4242424242424242")).toBe("4242 4242 4242 4242");
    expect(formatCardNumber("42424")).toBe("4242 4");
    expect(formatCardNumber("378282246310005")).toBe("3782 822463 10005");
    expect(formatCardNumber("3782822463100059999")).toBe("3782 822463 10005"); // Amex: máx. 15
    expect(formatCardNumber("4242-4242 abc")).toBe("4242 4242");
  });

  it("pone la barra del vencimiento sin trabar el borrado", () => {
    expect(formatExpiry("0")).toBe("0");
    expect(formatExpiry("08")).toBe("08");
    expect(formatExpiry("082")).toBe("08/2");
    expect(formatExpiry("0828")).toBe("08/28");
    expect(formatExpiry("08/28/99")).toBe("08/28");
    expect(formatExpiry("5")).toBe("05"); // mes de un dígito: completa el cero
    expect(formatExpiry("1")).toBe("1"); // puede ser 10, 11 o 12: espera
  });

  it("entiende el vencimiento y detecta si ya venció", () => {
    expect(parseExpiry("08/28")).toEqual({ month: 8, year: 2028 });
    expect(parseExpiry("08/2028")).toEqual({ month: 8, year: 2028 });
    expect(parseExpiry("13/28")).toBeNull();
    expect(parseExpiry("8/28")).toBeNull();
    expect(isExpired({ month: 11, year: 2026 }, NOW)).toBe(true);
    expect(isExpired({ month: 12, year: 2026 }, NOW)).toBe(false);
  });
});

describe("tarjeta", () => {
  it("Luhn y marcas", () => {
    expect(luhnOk("4242424242424242")).toBe(true);
    expect(luhnOk("4242424242424241")).toBe(false);
    expect(detectBrand("4242")).toBe("visa");
    expect(detectBrand("5555")).toBe("mastercard");
    expect(detectBrand("3782")).toBe("amex");
    expect(cvvLength("amex")).toBe(4);
    expect(cvvLength("visa")).toBe(3);
  });
});

describe("validateCardForm", () => {
  it("solo con los datos de la tarjeta ya es válido (no pide nombre, negocio ni teléfono)", () => {
    expect(validateCardForm(ok, { now: NOW })).toEqual({});
  });

  it("marca cada campo con problema", () => {
    const e = validateCardForm({ ...ok, holder: "", number: "4242 4242 4242 4241", expiry: "0828", cvv: "12", zip: "" }, { now: NOW });
    expect(Object.keys(e).sort()).toEqual(["cvv", "expiry", "holder", "number", "zip"]);
  });

  it("vencida, y CVV de 4 solo para American Express", () => {
    expect(validateCardForm({ ...ok, expiry: "11/26" }, { now: NOW }).expiry).toBe("La tarjeta está vencida");
    expect(validateCardForm({ ...ok, number: "3782 822463 10005", cvv: "1234" }, { now: NOW }).cvv).toBeUndefined();
    expect(validateCardForm({ ...ok, number: "3782 822463 10005", cvv: "123" }, { now: NOW }).cvv).toBeDefined();
  });

  it("el WhatsApp solo se pide cuando no viene del onboarding", () => {
    expect(validateCardForm(ok, { now: NOW }).phone).toBeUndefined();
    expect(validateCardForm(ok, { now: NOW, askPhone: true }).phone).toBeDefined();
    expect(validateCardForm({ ...ok, phone: "+1 305 555 0100" }, { now: NOW, askPhone: true }).phone).toBeUndefined();
  });
});

describe("buildCardBody", () => {
  it("manda el número sin espacios y el vencimiento en mes y año", () => {
    expect(buildCardBody(ok)).toEqual({ holder: "ANA PEREZ", number: "4242424242424242", exp_month: 8, exp_year: 2028, cvv: "123", zip: "33101" });
  });

  it("lleva el envío del onboarding, o el WhatsApp si no viene de ahí", () => {
    expect(buildCardBody(ok, { submissionId: "sub-1" })).toMatchObject({ submission_id: "sub-1" });
    expect(buildCardBody({ ...ok, phone: " +1 305 555 0100 " }, { askPhone: true })).toMatchObject({ contact_phone: "+1 305 555 0100" });
    expect("contact_phone" in buildCardBody({ ...ok, phone: "+1 305 555 0100" })).toBe(false); // sin askPhone no se manda
  });
});

describe("CRM › Tarjetas", () => {
  it("estado: pendiente, agregada o borrada sola", () => {
    expect(cardState({ status: "pending", purged_at: null })).toBe("pending");
    expect(cardState({ status: "added", purged_at: "2026-12-18T00:00:00Z" })).toBe("added");
    expect(cardState({ status: "pending", purged_at: "2026-12-31T00:00:00Z" })).toBe("expired");
  });

  it("cuenta los días que faltan para que se borre sola (14 en total)", () => {
    const now = new Date("2026-12-20T12:00:00Z");
    expect(cardDaysLeft("2026-12-20T08:00:00Z", now)).toBe(14);
    expect(cardDaysLeft("2026-12-15T08:00:00Z", now)).toBe(9);
    expect(cardDaysLeft("2026-11-01T08:00:00Z", now)).toBe(0);
  });
});
