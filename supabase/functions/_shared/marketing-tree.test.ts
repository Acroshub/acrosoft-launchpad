import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  buildMarketingTreePush, buildSubmissionData, parseMarketingTreeRequest, parseVariant, parseVisitorId, withVariantTag,
} from "./marketing-tree.ts";

const body = { name: "Carlos Ramírez", business: "Ramírez Tree Service", location: "Houston, TX 77002", whatsapp: "+1 713 555 0101" };

Deno.test("acepta el pedido completo y guarda la ubicación", () => {
  const r = parseMarketingTreeRequest(body);
  assert(r.ok);
  assertEquals(buildSubmissionData(r.value), {
    field_name: "Carlos Ramírez", field_business: "Ramírez Tree Service", field_location: "Houston, TX 77002", field_whatsapp: "+1 713 555 0101",
  });
  assert(buildMarketingTreePush(r.value).body.includes("Houston, TX 77002 · +1 713 555 0101"));
});

Deno.test("los 4 datos son obligatorios", () => {
  for (const bad of [{ name: "Ca" }, { business: " " }, { location: "" }, { location: "TX" }, { whatsapp: "+1" }, { whatsapp: "hola" }]) {
    assertEquals(parseMarketingTreeRequest({ ...body, ...bad }).ok, false, JSON.stringify(bad));
  }
  assertEquals(parseMarketingTreeRequest(null).ok, false);
});

Deno.test("sigue aceptando el formulario anterior (correo en lugar de ubicación)", () => {
  const r = parseMarketingTreeRequest({ ...body, location: undefined, email: "Carlos@Ejemplo.com" });
  assert(r.ok);
  assertEquals(r.value.email, "carlos@ejemplo.com");
  assertEquals(buildSubmissionData(r.value).field_email, "carlos@ejemplo.com");
  assertEquals(parseMarketingTreeRequest({ ...body, location: undefined, email: "mal" }).ok, false);
});

Deno.test("quita HTML de los textos", () => {
  const r = parseMarketingTreeRequest({ ...body, business: "<b>Pinos</b> LLC" });
  assert(r.ok);
  assertEquals(r.value.business, "Pinos LLC");
});

Deno.test("split test: solo acepta las dos versiones y etiqueta la primera que vio", () => {
  assertEquals(parseVariant({ variant: "pasos" }), "pasos");
  assertEquals(parseVariant({ variant: "game" }), null);
  assertEquals(parseVariant(null), null);
  assertEquals(withVariantTag(["marketing-tree"], "pasos"), ["marketing-tree", "marketing-tree-v-pasos"]);
  assertEquals(withVariantTag(["marketing-tree-v-normal"], "pasos"), ["marketing-tree-v-normal"]);
  assertEquals(withVariantTag(["marketing-tree"], null), ["marketing-tree"]);
});

Deno.test("split test: el visitor_id tiene que ser un uuid", () => {
  assertEquals(parseVisitorId({ visitor_id: "3F2504E0-4F89-41D3-9A0C-0305E82C3301" }), "3f2504e0-4f89-41d3-9a0c-0305e82c3301");
  assertEquals(parseVisitorId({ visitor_id: "abc" }), null);
});
