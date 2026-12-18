import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  MARKETING_HVAC_SLUG, MARKETING_HVAC_TAG, buildSubmissionData, marketingHvacLeadCustomData, parseMarketingHvacRequest, parseVariant, variantTag,
  withVariantTag,
} from "./marketing-hvac.ts";

const body = { name: "Carlos Ramírez", business: "Ramírez Heating & Air", location: "Phoenix, AZ 85004", whatsapp: "+1 602 555 0101" };

Deno.test("el formulario es el mismo que el de /marketing-tree: los mismos 4 datos, con los mismos ids", () => {
  const r = parseMarketingHvacRequest(body);
  assert(r.ok);
  assertEquals(buildSubmissionData(r.value), {
    field_name: "Carlos Ramírez", field_business: "Ramírez Heating & Air", field_location: "Phoenix, AZ 85004", field_whatsapp: "+1 602 555 0101",
  });
  for (const bad of [{ name: "Ca" }, { business: " " }, { location: "" }, { whatsapp: "hola" }]) {
    assertEquals(parseMarketingHvacRequest({ ...body, ...bad }).ok, false, JSON.stringify(bad));
  }
});

Deno.test("etiquetas propias: nunca las de tree service", () => {
  assertEquals(MARKETING_HVAC_SLUG, "marketing-hvac");
  assertEquals(MARKETING_HVAC_TAG, "marketing-hvac");
  assertEquals(variantTag("pasos"), "marketing-hvac-v-pasos");
});

Deno.test("split test: etiqueta la primera versión que vio y solo acepta las dos versiones", () => {
  assertEquals(parseVariant({ variant: "pasos" }), "pasos");
  assertEquals(parseVariant({ variant: "game" }), null);
  assertEquals(withVariantTag(["marketing-hvac"], "pasos"), ["marketing-hvac", "marketing-hvac-v-pasos"]);
  assertEquals(withVariantTag(["marketing-hvac-v-normal"], "pasos"), ["marketing-hvac-v-normal"]);
  assertEquals(withVariantTag(["marketing-hvac"], null), ["marketing-hvac"]);
  // Una etiqueta de la versión de tree service no cuenta como la de HVAC.
  assertEquals(withVariantTag(["marketing-tree-v-normal"], "pasos"), ["marketing-tree-v-normal", "marketing-hvac-v-pasos"]);
});

Deno.test("el Lead lleva el contenido de HVAC y la versión", () => {
  assertEquals(marketingHvacLeadCustomData(null).content_ids, ["marketing-hvac"]);
  assertEquals(marketingHvacLeadCustomData("pasos").ab_variant, "pasos");
});
