import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  MARKETING_CARPENTRY_SLUG, MARKETING_CARPENTRY_TAG, buildSubmissionData, parseMarketingCarpentryRequest, parseVariant, variantTag,
  withVariantTag,
} from "./marketing-carpentry.ts";

const body = { name: "Carlos Ramírez", business: "Ramírez Finish Carpentry", location: "Phoenix, AZ 85004", whatsapp: "+1 602 555 0101" };

Deno.test("el formulario es el mismo que el de /marketing-tree: los mismos 4 datos, con los mismos ids", () => {
  const r = parseMarketingCarpentryRequest(body);
  assert(r.ok);
  assertEquals(buildSubmissionData(r.value), {
    field_name: "Carlos Ramírez", field_business: "Ramírez Finish Carpentry", field_location: "Phoenix, AZ 85004", field_whatsapp: "+1 602 555 0101",
  });
  for (const bad of [{ name: "Ca" }, { business: " " }, { location: "" }, { whatsapp: "hola" }]) {
    assertEquals(parseMarketingCarpentryRequest({ ...body, ...bad }).ok, false, JSON.stringify(bad));
  }
});

Deno.test("etiquetas propias: nunca las de tree service", () => {
  assertEquals(MARKETING_CARPENTRY_SLUG, "marketing-carpentry");
  assertEquals(MARKETING_CARPENTRY_TAG, "marketing-carpentry");
  assertEquals(variantTag("pasos"), "marketing-carpentry-v-pasos");
});

Deno.test("split test: etiqueta la primera versión que vio y solo acepta las dos versiones", () => {
  assertEquals(parseVariant({ variant: "pasos" }), "pasos");
  assertEquals(parseVariant({ variant: "game" }), null);
  assertEquals(withVariantTag(["marketing-carpentry"], "pasos"), ["marketing-carpentry", "marketing-carpentry-v-pasos"]);
  assertEquals(withVariantTag(["marketing-carpentry-v-normal"], "pasos"), ["marketing-carpentry-v-normal"]);
  assertEquals(withVariantTag(["marketing-carpentry"], null), ["marketing-carpentry"]);
  // Una etiqueta de la versión de tree service no cuenta como la de Finish Carpentry.
  assertEquals(withVariantTag(["marketing-tree-v-normal"], "pasos"), ["marketing-tree-v-normal", "marketing-carpentry-v-pasos"]);
});
