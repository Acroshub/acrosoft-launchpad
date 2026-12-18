"use strict";
const KEY_RE = /^vad_[0-9a-f]{48}$/;
const $ = (id) => document.getElementById(id);

const ask = (msg) => new Promise((resolve) =>
  chrome.runtime.sendMessage({ type: "va", ...msg }, (r) => resolve(chrome.runtime.lastError ? { ok: false, error: "La extensión no respondió." } : r)));

function showError(text) { $("error").textContent = text; $("error").hidden = !text; }

function show(key) {
  const connected = KEY_RE.test(key || "");
  $("form").hidden = connected;
  $("done").hidden = !connected;
  if (connected) $("hint").textContent = `vad_••••${key.slice(-4)}`;
  else { $("key").value = ""; $("key").focus(); }
}

$("connect").addEventListener("click", async () => {
  const key = $("key").value.trim();
  if (!KEY_RE.test(key)) return showError("Esa no parece una llave: empieza con vad_.");
  showError("");
  $("connect").disabled = true;
  $("connect").textContent = "Conectando…";
  const r = await ask({ action: "ping", key });
  $("connect").disabled = false;
  $("connect").textContent = "Conectar";
  if (!r.ok) return showError(r.error || "El CRM no aceptó la llave.");
  await chrome.storage.local.set({ vadKey: key }); // las pestañas de la Biblioteca se reconectan solas
  show(key);
});
$("key").addEventListener("keydown", (e) => { if (e.key === "Enter") $("connect").click(); });

$("test").addEventListener("click", async () => {
  $("test").textContent = "Probando…";
  const r = await ask({ action: "ping" });
  $("test").textContent = r.ok ? "✓ Funciona" : "No conecta";
  setTimeout(() => { $("test").textContent = "Probar"; }, 2000);
  if (!r.ok && r.code === "bad-key") { await chrome.storage.local.remove("vadKey"); show(""); showError(r.error); }
});

$("change").addEventListener("click", async () => {
  await chrome.storage.local.remove("vadKey");
  show("");
});

chrome.storage.local.get("vadKey").then(({ vadKey }) => show(vadKey));
