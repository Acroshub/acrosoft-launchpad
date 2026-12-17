import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  MARKETING_TERMITE_SLUG, MARKETING_TERMITE_TAG, buildSubmissionData, marketingTermiteLeadCustomData, parseMarketingTermiteRequest, parseVariant, variantTag,
  withVariantTag,
} from "./marketing-termite.ts";

const body = { name: "Carlos Ramírez", business: "Ramírez Termite Control", location: "Phoenix, AZ 85004", whatsapp: "+1 602 555 0101" };

Deno.test("el formulario es el mismo que el de /marketing-tree: los mismos 4 datos, con los mismos ids", () => {
  const r = parseMarketingTermiteRequest(body);
  assert(r.ok);
  assertEquals(buildSubmissionData(r.value), {
    field_name: "Carlos Ramírez", field_business: "Ramírez Termite Control", field_location: "Phoenix, AZ 85004", field_whatsapp: "+1 602 555 0101",
  });
  for (const bad of [{ name: "Ca" }, { business: " " }, { location: "" }, { whatsapp: "hola" }]) {
    assertEquals(parseMarketingTermiteRequest({ ...body, ...bad }).ok, false, JSON.stringify(bad));
  }
});

Deno.test("etiquetas propias: nunca las de tree service", () => {
  assertEquals(MARKETING_TERMITE_SLUG, "marketing-termite");
  assertEquals(MARKETING_TERMITE_TAG, "marketing-termite");
  assertEquals(variantTag("pasos"), "marketing-termite-v-pasos");
});

Deno.test("split test: etiqueta la primera versión que vio y solo acepta las dos versiones", () => {
  assertEquals(parseVariant({ variant: "pasos" }), "pasos");
  assertEquals(parseVariant({ variant: "game" }), null);
  assertEquals(withVariantTag(["marketing-termite"], "pasos"), ["marketing-termite", "marketing-termite-v-pasos"]);
  assertEquals(withVariantTag(["marketing-termite-v-normal"], "pasos"), ["marketing-termite-v-normal"]);
  assertEquals(withVariantTag(["marketing-termite"], null), ["marketing-termite"]);
  // Una etiqueta de la versión de tree service no cuenta como la de termite.
  assertEquals(withVariantTag(["marketing-tree-v-normal"], "pasos"), ["marketing-tree-v-normal", "marketing-termite-v-pasos"]);
});

Deno.test("el Lead lleva el contenido de termite y la versión", () => {
  assertEquals(marketingTermiteLeadCustomData(null).content_ids, ["marketing-termite"]);
  assertEquals(marketingTermiteLeadCustomData("pasos").ab_variant, "pasos");
});
