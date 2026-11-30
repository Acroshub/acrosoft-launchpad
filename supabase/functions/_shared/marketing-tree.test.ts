import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { buildMarketingTreePush, buildSubmissionData, parseMarketingTreeRequest } from "./marketing-tree.ts";

const body = { name: "Carlos Ramírez", business: "Ramírez Tree Service", whatsapp: "+1 713 555 0101", email: "Carlos@Ejemplo.com" };

Deno.test("acepta el pedido completo y normaliza el correo", () => {
  const r = parseMarketingTreeRequest(body);
  assert(r.ok);
  assertEquals(r.value.email, "carlos@ejemplo.com");
  assertEquals(buildSubmissionData(r.value), {
    field_name: "Carlos Ramírez", field_business: "Ramírez Tree Service", field_whatsapp: "+1 713 555 0101", field_email: "carlos@ejemplo.com",
  });
  assert(buildMarketingTreePush(r.value).body.includes("+1 713 555 0101"));
});

Deno.test("los 4 datos son obligatorios", () => {
  for (const bad of [{ name: "Ca" }, { business: " " }, { whatsapp: "+1" }, { whatsapp: "hola" }, { email: "" }, { email: "mal" }]) {
    assertEquals(parseMarketingTreeRequest({ ...body, ...bad }).ok, false, JSON.stringify(bad));
  }
  assertEquals(parseMarketingTreeRequest(null).ok, false);
});

Deno.test("quita HTML de los textos", () => {
  const r = parseMarketingTreeRequest({ ...body, business: "<b>Pinos</b> LLC" });
  assert(r.ok);
  assertEquals(r.value.business, "Pinos LLC");
});
