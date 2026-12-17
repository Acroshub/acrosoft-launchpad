import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { mergeIntoExistingContact, PHONE_FIRST_FORM_SLUGS, type ExistingContact, type FormIncoming } from "./contact-merge.ts";

const existing = (p: Partial<ExistingContact> = {}): ExistingContact => ({
  id: "c1", name: "Carlos", email: null, phone: "+1 305 555 0100", tags: ["marketing-tree"], custom_fields: { otro: { a: 1 } }, ...p,
});
const incoming = (p: Partial<FormIncoming> = {}): FormIncoming => ({
  name: "Pérez Tree Care", email: "", phone: "3055550100", autoTags: ["onboarding-acros"], formId: "form-1", formData: { "ob-name": "Pérez Tree Care" }, ...p,
});

Deno.test("solo el onboarding se guarda primero por teléfono", () => {
  assertEquals(PHONE_FIRST_FORM_SLUGS, ["onboarding-acros"]);
});

Deno.test("no pisa el nombre ni el teléfono que el contacto ya tenía", () => {
  const patch = mergeIntoExistingContact(existing(), incoming());
  assertEquals("name" in patch, false);
  assertEquals("phone" in patch, false);
});

Deno.test("suma las etiquetas sin repetir y guarda las respuestas junto a las anteriores", () => {
  const patch = mergeIntoExistingContact(existing({ tags: ["marketing-tree", "onboarding-acros"] }), incoming());
  assertEquals(patch.tags, ["marketing-tree", "onboarding-acros"]);
  assertEquals(patch.custom_fields, { otro: { a: 1 }, "form-1": { "ob-name": "Pérez Tree Care" } });
});

Deno.test("completa lo que estaba vacío (nombre «Sin nombre», correo, teléfono)", () => {
  const patch = mergeIntoExistingContact(
    existing({ name: "Sin nombre", email: null, phone: null }),
    incoming({ email: "ana@pereztree.com" }),
  );
  assertEquals(patch.name, "Pérez Tree Care");
  assertEquals(patch.email, "ana@pereztree.com");
  assertEquals(patch.phone, "3055550100");
});

Deno.test("sin respuestas no toca los campos personalizados; sin etiquetas previas crea la lista", () => {
  const patch = mergeIntoExistingContact(existing({ tags: null, custom_fields: null }), incoming({ formData: {} }));
  assertEquals("custom_fields" in patch, false);
  assertEquals(patch.tags, ["onboarding-acros"]);
});
