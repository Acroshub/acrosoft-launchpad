"use strict";
const KEY_RE = /^vad_[0-9a-f]{48}$/;
const $ = (id) => document.getElementById(id);
const input = $("key");
const status = $("status");

const say = (text, kind = "") => { status.textContent = text; status.className = kind; };
const ask = (msg) => new Promise((resolve) => chrome.runtime.sendMessage({ type: "va", ...msg }, (r) => resolve(chrome.runtime.lastError ? { ok: false, error: "La extensión no respondió." } : r)));

async function load() {
  const { vadKey } = await chrome.storage.local.get("vadKey");
  if (KEY_RE.test(vadKey || "")) {
    input.value = "";
    input.placeholder = `vad_…${vadKey.slice(-4)} (guardada)`;
    say("Hay una llave guardada.", "ok");
  }
}

/** La llave escrita en el campo, o la guardada si el campo está vacío. */
async function currentKey() {
  const typed = input.value.trim();
  if (typed) return typed;
  const { vadKey } = await chrome.storage.local.get("vadKey");
  return vadKey || "";
}

$("save").addEventListener("click", async () => {
  const key = input.value.trim();
  if (!KEY_RE.test(key)) return say("Esa llave no tiene el formato correcto (vad_ y 48 letras/números).", "bad");
  const r = await ask({ action: "ping", key });
  if (!r.ok) return say(r.error || "El CRM no aceptó la llave.", "bad");
  await chrome.storage.local.set({ vadKey: key });
  input.value = "";
  input.placeholder = `vad_…${key.slice(-4)} (guardada)`;
  say("Llave guardada y conexión correcta ✓", "ok");
});

$("test").addEventListener("click", async () => {
  const key = await currentKey();
  if (!KEY_RE.test(key)) return say("Primero pega tu llave.", "bad");
  say("Probando…");
  const r = await ask({ action: "ping", key });
  say(r.ok ? "Conexión correcta ✓" : r.error || "No se pudo conectar.", r.ok ? "ok" : "bad");
});

$("clear").addEventListener("click", async () => {
  await chrome.storage.local.remove("vadKey");
  input.value = "";
  input.placeholder = "vad_…";
  say("Llave borrada de este navegador.");
});

load();
