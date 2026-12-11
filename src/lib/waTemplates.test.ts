import { describe, expect, it } from "vitest";
import { isEditableTemplate, isSendableTemplate } from "./waTemplates";

const base = { category: "MARKETING" as const, header_type: "NONE" as const, header_text: null, buttons: [] };

describe("isSendableTemplate", () => {
  it("acepta cuerpo con botones simples y encabezado de texto fijo", () => {
    expect(isSendableTemplate(base)).toBe(true);
    expect(isSendableTemplate({ ...base, category: "UTILITY", header_type: "TEXT", header_text: "Hola",
      buttons: [{ type: "QUICK_REPLY", text: "No" }, { type: "URL", text: "Ver", url: "https://x.com" }] })).toBe(true);
  });

  it("rechaza lo que el CRM no sabe rellenar", () => {
    expect(isSendableTemplate({ ...base, category: "AUTHENTICATION" })).toBe(false);
    expect(isSendableTemplate({ ...base, header_type: "IMAGE" })).toBe(false);
    expect(isSendableTemplate({ ...base, header_type: "TEXT", header_text: "Hola {{1}}" })).toBe(false);
    expect(isSendableTemplate({ ...base, buttons: [{ type: "URL", text: "Ver", url: "https://x.com/{{1}}" }] })).toBe(false);
    expect(isSendableTemplate({ ...base, buttons: [{ type: "COPY_CODE", text: "Copiar" } as never] })).toBe(false);
  });
});

describe("isEditableTemplate", () => {
  it("solo plantillas sin encabezado y que no sean de autenticación", () => {
    expect(isEditableTemplate(base)).toBe(true);
    expect(isEditableTemplate({ ...base, header_type: "TEXT", header_text: "Hola" })).toBe(false);
    expect(isEditableTemplate({ ...base, category: "AUTHENTICATION" })).toBe(false);
  });
});
