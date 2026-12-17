import { assert, assertEquals, assertNotEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { decryptCard, detectBrand, encryptCard, importVaultKey, luhnOk, parseCardRequest, type CardSecret } from "./card-vault.ts";

// Números de prueba públicos de Stripe/Visa (no son tarjetas reales).
const VISA = "4242 4242 4242 4242";
const MC = "5555555555554444";
const AMEX = "378282246310005";
const NOW = new Date("2026-12-17T12:00:00Z");

const base = {
  holder: "ANA PEREZ", number: VISA, exp_month: 8, exp_year: 28, cvv: "123", zip: "33101",
};
const parse = (patch: Record<string, unknown> = {}) => parseCardRequest({ ...base, ...patch }, NOW);

Deno.test("Luhn y marcas", () => {
  assert(luhnOk("4242424242424242"));
  assert(!luhnOk("4242424242424241"));
  assert(!luhnOk("1234"));
  assertEquals(detectBrand("4242424242424242"), "visa");
  assertEquals(detectBrand(MC), "mastercard");
  assertEquals(detectBrand("2221000000000009"), "mastercard");
  assertEquals(detectBrand(AMEX), "amex");
  assertEquals(detectBrand("6011111111111117"), "discover");
  assertEquals(detectBrand("9999999999999995"), "other");
});

Deno.test("una solicitud válida normaliza los datos y deja marca y últimos 4", () => {
  const r = parse();
  assert(r.ok);
  if (!r.ok) return;
  assertEquals(r.value.brand, "visa");
  assertEquals(r.value.last4, "4242");
  assertEquals(r.value.secret.number, "4242424242424242");
  assertEquals(r.value.secret.exp_year, 2028); // año de 2 dígitos → 4
  assertEquals(r.value.contactPhone, ""); // del onboarding no se pide teléfono
});

Deno.test("solo pide los datos de la tarjeta: nada más es obligatorio", () => {
  assert(parseCardRequest({ holder: "A B", number: VISA, exp_month: 12, exp_year: 2030, cvv: "123", zip: "33101" }, NOW).ok);
});

Deno.test("el teléfono y el envío del onboarding son opcionales, pero si vienen se validan", () => {
  const ok = parse({ contact_phone: "+1 305 555 0100", submission_id: "2b6d1dae-110e-4e23-9442-540210d4d03d" });
  assert(ok.ok);
  if (ok.ok) {
    assertEquals(ok.value.contactPhone, "+1 305 555 0100");
    assertEquals(ok.value.submissionId, "2b6d1dae-110e-4e23-9442-540210d4d03d");
  }
  assertEquals(parse({ contact_phone: "abc" }).ok, false);
  const bad = parse({ submission_id: "no-es-un-uuid" });
  assert(bad.ok);
  if (bad.ok) assertEquals(bad.value.submissionId, ""); // un id inválido se ignora
});

Deno.test("rechaza lo inválido, con un mensaje claro", () => {
  assertEquals(parse({ number: "4242 4242 4242 4241" }).ok, false);
  assertEquals(parse({ cvv: "12" }).ok, false);
  assertEquals(parse({ cvv: "12a" }).ok, false);
  assertEquals(parse({ exp_month: 13 }).ok, false);
  assertEquals(parse({ exp_month: 11, exp_year: 2026 }).ok, false); // vencida (nov 2026, hoy dic 2026)
  assertEquals(parse({ exp_month: 12, exp_year: 2026 }).ok, true); // vence este mes: aún sirve
  assertEquals(parse({ exp_year: 2060 }).ok, false);
  assertEquals(parse({ zip: "" }).ok, false);
  assertEquals(parse({ holder: "" }).ok, false);
  assertEquals(parseCardRequest(null, NOW).ok, false);
});

Deno.test("American Express usa CVV de 4 dígitos; las demás, 3", () => {
  assertEquals(parse({ number: AMEX, cvv: "1234" }).ok, true);
  assertEquals(parse({ number: AMEX, cvv: "123" }).ok, false);
  assertEquals(parse({ number: MC, cvv: "1234" }).ok, false);
});

Deno.test("el nombre de la tarjeta se limpia (sin HTML)", () => {
  const r = parse({ holder: "<b>ANA</b> PEREZ" });
  assert(r.ok);
  if (r.ok) assertEquals(r.value.secret.holder, "ANA PEREZ");
});

const KEY_B64 = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const secret: CardSecret = { holder: "ANA PEREZ", number: "4242424242424242", exp_month: 8, exp_year: 2028, cvv: "123", zip: "33101" };

Deno.test("cifra y descifra; el texto cifrado no contiene el número", async () => {
  const key = await importVaultKey(KEY_B64);
  const vault = await encryptCard(key, "row-1", secret);
  assert(vault.startsWith("v1."));
  assert(!vault.includes("4242"));
  assertEquals(await decryptCard(key, "row-1", vault), secret);
});

Deno.test("cada cifrado usa un IV distinto", async () => {
  const key = await importVaultKey(KEY_B64);
  assertNotEquals(await encryptCard(key, "row-1", secret), await encryptCard(key, "row-1", secret));
});

Deno.test("no se puede descifrar en otra fila, con otra llave ni con el texto alterado", async () => {
  const key = await importVaultKey(KEY_B64);
  const vault = await encryptCard(key, "row-1", secret);
  await assertRejects(() => decryptCard(key, "row-2", vault)); // otra fila
  const otherKey = await importVaultKey(btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))));
  await assertRejects(() => decryptCard(otherKey, "row-1", vault)); // otra llave
  const parts = vault.split(".");
  const tampered = `${parts[0]}.${parts[1]}.${parts[2].slice(0, -4)}AAAA`;
  await assertRejects(() => decryptCard(key, "row-1", tampered)); // alterado
});

Deno.test("la llave debe existir y medir 32 bytes", async () => {
  await assertRejects(() => importVaultKey(undefined));
  await assertRejects(() => importVaultKey(btoa("corta")));
});
