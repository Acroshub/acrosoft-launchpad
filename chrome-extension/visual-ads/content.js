// Visual Ads — lo que se ve sobre la Biblioteca de Anuncios de Meta:
//  · en cada anuncio: versiones (×12), días corriendo (ámbar si pasa de 90) y el botón Guardar;
//  · al guardar, un panel con etiquetas (la búsqueda se pone sola, sugerencias del CRM), favorito, actualizar y quitar;
//  · abajo a la derecha: interruptor «+90 días» que atenúa los demás, y el estado de la conexión.
// Guarda un anuncio a la vez y solo con un clic tuyo. Lo único automático es renovar las URLs (que caducan) y el
// estado de anuncios que YA guardaste, cuando aparecen en pantalla.
(function () {
  "use strict";
  if (window.__vaLoaded) return;
  window.__vaLoaded = true;
  const X = window.VAExtract;
  const P = window.VAParse;
  if (!X || !P) return;

  const REFRESH_GAP_MS = 2000;  // renovaciones automáticas de a una, sin apurar al servidor
  const BADGE_RETRY_MS = 30000; // si el texto de la tarjeta tarda en cargar, se reintenta leerlo durante este tiempo

  const entries = new Set();          // un registro por tarjeta con botón
  const byCard = new WeakMap();       // tarjeta → registro
  const savedInfo = new Map();        // id → { tags, is_favorite, is_active, refreshed_at, has_thumb } (lo que dice el CRM)
  const checkedIds = new Set();       // ids ya consultados al CRM
  const refreshedIds = new Set();     // ids ya renovados en esta visita
  const refreshQueue = [];
  let refreshTimer = 0;
  let scanTimer = 0;
  let crmTags = [];
  let recentTags = [];
  let onlyWinners = false;
  let connection = "unknown";         // ok | no-key | bad-key | offline | unknown
  let stale = false;                  // la extensión se recargó y esta copia quedó desconectada: hay que recargar la página

  const STALE = { ok: false, code: "reload", error: "La extensión se actualizó: recarga la página." };
  const send = (msg) =>
    new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: "va", ...msg }, (res) => {
          if (chrome.runtime.lastError) {
            // Con la extensión viva, un error aquí es pasajero (el service worker estaba despertando): no es «recarga».
            if (chrome.runtime && chrome.runtime.id) return resolve({ ok: false, error: "La extensión no respondió: vuelve a intentar." });
            markStale();
            return resolve(STALE);
          }
          resolve(res || { ok: false, error: "La extensión no respondió." });
        });
      } catch {
        markStale();
        resolve(STALE);
      }
    });

  /** Todos los botones pasan a «Recargar»: un clic recarga la página y vuelve a cargar la extensión nueva. */
  function markStale() {
    if (stale) return;
    stale = true;
    setTimeout(() => {
      for (const e of entries) { e.state = "reload"; e.open = false; e.render(); }
      renderDock();
    }, 0);
  }

  const store = {
    get: (keys) => new Promise((r) => { try { chrome.storage.local.get(keys, (v) => r(v || {})); } catch { r({}); } }),
    set: (obj) => { try { chrome.storage.local.set(obj); } catch { /* contexto invalidado */ } },
  };

  // ─── Piezas de interfaz ────────────────────────────────────────────────────

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else el.setAttribute(k, v);
    }
    for (const kid of kids) if (kid != null) el.append(kid);
    return el;
  }

  // Iconos (trazos de lucide): nítidos a cualquier tamaño y sin depender de fuentes de la página.
  const ICONS = {
    bookmark: ["M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"],
    check: ["M20 6 9 17l-5-5"],
    star: ["M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"],
    refresh: ["M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8", "M21 3v5h-5"],
    trash: ["M3 6h18", "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6", "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"],
    x: ["M18 6 6 18", "M6 6l12 12"],
    plus: ["M12 5v14", "M5 12h14"],
    clock: ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z", "M12 6v6l4 2"],
    ended: ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z", "M9 9h6v6H9z"],
    flame: ["M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"],
    layers: ["M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z", "M22 17.65l-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65", "M22 12.65l-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"],
    info: ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z", "M12 16v-4", "M12 8h.01"],
    key: ["M2.59 18.41A2 2 0 0 0 2 19.83V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.17a2 2 0 0 0 1.42-.59l.81-.81a6.5 6.5 0 1 0-4.17-4.17z", "M16.5 7.5h.01"],
  };
  function icon(name, size = 14) {
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor",
      "stroke-width": "2.2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(k, String(v));
    for (const d of ICONS[name]) { const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); svg.append(p); }
    return svg;
  }

  function adopt(root, css) {
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      root.adoptedStyleSheets = [sheet]; // no depende de que la página deje poner <style> en línea
    } catch {
      root.append(h("style", { text: css }));
    }
  }

  // La página de Facebook no debe enterarse de nada de lo que se toque en nuestros controles (las tarjetas son clicables).
  const isolate = (host) => {
    for (const type of ["click", "mousedown", "mouseup", "pointerdown", "pointerup", "keydown", "keyup", "keypress", "input"]) {
      host.addEventListener(type, (e) => e.stopPropagation());
    }
  };

  const FONT = `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;

  const CARD_CSS = `
    :host { all: initial; }
    [hidden] { display: none !important; }
    * { box-sizing: border-box; }
    /* El reinicio va en una regla propia y primero: si fuera dentro de una clase posterior (p. ej. .save),
       borraría la forma que le da .pill (alto, relleno, esquinas, sombra). */
    button { all: unset; box-sizing: border-box; cursor: pointer; }
    .wrap { font: 600 12px/1 ${FONT}; color: #fff; display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
    .bar { display: flex; align-items: center; gap: 4px; }
    .pill { display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 10px 0 9px; border-radius: 999px; white-space: nowrap;
      box-shadow: 0 1px 2px rgba(0,0,0,.2), 0 4px 12px rgba(0,0,0,.18); }
    .chip { background: rgba(17,24,39,.86); }
    .chip[data-tone="ended"] { background: rgba(75,85,99,.92); }
    .chip[data-tone="long"] { background: #f59e0b; color: #1c1200; }
    .save { font: 600 12px/1 ${FONT}; background: #0f766e; color: #fff; }
    .save:focus-visible { outline: 2px solid #5eead4; outline-offset: 2px; }
    .save:hover { background: #0d9488; }
    .save[data-state="saved"] { background: #fff; color: #0f766e; }
    .save[data-state="saved"]:hover { background: #f0fdfa; }
    .save[data-state="error"] { background: #dc2626; }
    .save[data-state="reload"] { background: #f59e0b; color: #1c1200; }
    .save[data-state="saving"] { cursor: progress; opacity: .85; }
    .save .mini-star { color: #f59e0b; display: none; }
    .save[data-fav="true"] .mini-star { display: inline-flex; }
    .save .mini-star svg { fill: currentColor; }
    .spin { width: 12px; height: 12px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%;
      animation: va-spin .7s linear infinite; }
    @keyframes va-spin { to { transform: rotate(360deg); } }

    .panel { width: 280px; background: #fff; color: #111827; border-radius: 14px; padding: 12px; display: grid; gap: 10px;
      box-shadow: 0 0 0 1px rgba(15,23,42,.06), 0 12px 32px rgba(15,23,42,.28); font: 500 13px/1.3 ${FONT}; }
    .tags { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .tag { display: inline-flex; align-items: center; gap: 2px; height: 26px; padding: 0 4px 0 10px; border-radius: 999px;
      background: #ccfbf1; color: #115e59; font: 600 12px/1 ${FONT}; }
    .tag button { all: unset; cursor: pointer; display: grid; place-items: center; width: 20px; height: 20px; border-radius: 999px; }
    .tag button:hover { background: rgba(15,118,110,.16); }
    .add { flex: 1 1 100px; min-width: 100px; height: 26px; border: 0; outline: 0; background: transparent; padding: 0 2px;
      font: 500 13px/1 ${FONT}; color: #111827; }
    .add::placeholder { color: #94a3b8; }
    .sugs { display: flex; flex-wrap: wrap; gap: 6px; }
    .sug { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; gap: 3px; height: 24px;
      padding: 0 9px 0 6px; border-radius: 999px; border: 1px dashed #cbd5e1; color: #475569; font: 500 12px/1 ${FONT}; }
    .sug:hover { border: 1px solid #0f766e; color: #0f766e; background: #f0fdfa; }
    .foot { display: flex; align-items: center; gap: 2px; border-top: 1px solid #f1f5f9; padding-top: 8px; }
    .ib { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      min-width: 34px; height: 34px; padding: 0 8px; border-radius: 10px; color: #64748b; font: 600 12px/1 ${FONT}; }
    .ib:hover { background: #f1f5f9; color: #0f172a; }
    .ib.fav[data-on="true"] { color: #f59e0b; }
    .ib.fav[data-on="true"] svg { fill: currentColor; }
    .ib.del:hover, .ib.del[data-confirm="true"] { color: #dc2626; background: #fef2f2; }
    .ib.ok { color: #0f766e; }
    .spacer { flex: 1; }
    .msg { color: #475569; font: 500 12px/1.4 ${FONT}; }
    .msg[data-error="true"] { color: #b91c1c; }
    .cta { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      height: 34px; border-radius: 10px; background: #0f766e; color: #fff; font: 600 13px/1 ${FONT}; }
    .cta:hover { background: #0d9488; }
  `;

  const DOCK_CSS = `
    :host { all: initial; }
    [hidden] { display: none !important; }
    * { box-sizing: border-box; }
    .dock { display: flex; align-items: center; gap: 12px; height: 44px; padding: 0 8px 0 14px; border-radius: 999px;
      background: #0f172a; color: #fff; font: 600 13px/1 ${FONT}; box-shadow: 0 10px 30px rgba(0,0,0,.32); }
    .switch { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; color: #e2e8f0; }
    .switch .ic { display: inline-flex; color: #94a3b8; }
    .switch[aria-checked="true"] .ic { color: #f59e0b; }
    .track { position: relative; width: 34px; height: 20px; border-radius: 999px; background: #334155; transition: background .15s; }
    .track::after { content: ""; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%;
      background: #fff; transition: transform .15s; }
    .switch[aria-checked="true"] .track { background: #f59e0b; }
    .switch[aria-checked="true"] .track::after { transform: translateX(14px); }
    .count { color: #94a3b8; font: 500 13px/1 ${FONT}; font-variant-numeric: tabular-nums; }
    .count b { color: #fff; font-weight: 700; }
    .status { width: 30px; height: 30px; display: grid; place-items: center; border-radius: 999px; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: #64748b; }
    .status[data-s="ok"] .dot { background: #22c55e; }
    .status[data-s="offline"] .dot { background: #ef4444; }
    .connect { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; height: 30px;
      padding: 0 12px; border-radius: 999px; background: #f59e0b; color: #1c1200; font: 700 12px/1 ${FONT}; }
  `;

  // ─── Datos guardados ───────────────────────────────────────────────────────

  const entriesOf = (id) => [...entries].filter((e) => e.id === id);

  /** Lo que respondió el CRM tras guardar/consultar un anuncio: se refleja en todas sus tarjetas en pantalla. */
  function applySaved(id, patch) {
    const info = { ...(savedInfo.get(id) || { tags: [], is_favorite: false }), ...patch };
    savedInfo.set(id, info);
    for (const e of entriesOf(id)) {
      if (e.state !== "saving" && !stale) e.state = "saved";
      e.tags = info.tags || [];
      e.favorite = !!info.is_favorite;
      e.render();
    }
  }

  /** Guarda (o vuelve a guardar) el anuncio con lo que se ve ahora en la página. */
  async function saveAd(entry, opts = {}) {
    const ad = X.extractAd(entry.card, entry.id);
    const r = await send({
      action: "save",
      ad,
      thumbUrl: opts.withThumb ? X.pickThumbSource(ad.media) : "",
      tags: opts.tags || [],
      untag: opts.untag || [],
      favorite: opts.favorite,
    });
    if (r.ok) {
      const prev = savedInfo.get(entry.id) || {};
      applySaved(entry.id, {
        tags: r.data.tags ?? prev.tags ?? [],
        is_favorite: r.data.is_favorite ?? prev.is_favorite ?? false,
        is_active: typeof ad.is_active === "boolean" ? ad.is_active : prev.is_active,
        refreshed_at: ad.media.length ? new Date().toISOString() : prev.refreshed_at,
        has_thumb: !!prev.has_thumb || r.thumb === true,
      });
    } else noteConnection(r);
    return { r, ad };
  }

  async function loadCrmTags() {
    const r = await send({ action: "tags" });
    if (r.ok) crmTags = (r.data.tags || []).map((t) => t.tag);
  }

  function rememberTags(tags) {
    recentTags = [...tags, ...recentTags.filter((t) => !tags.includes(t))].slice(0, 8);
    store.set({ vaRecentTags: recentTags });
  }

  function noteConnection(r) {
    const next = r.ok ? "ok" : r.code === "no-key" ? "no-key" : r.code === "bad-key" ? "bad-key" : r.code === "network" ? "offline" : connection;
    if (next !== connection) { connection = next; renderDock(); }
  }

  // ─── Tarjeta de un anuncio ─────────────────────────────────────────────────

  function createEntry(card, id) {
    const info = savedInfo.get(id);
    const entry = {
      id, card, host: null, born: Date.now(), dur: null, versions: null, meta: null, dimmed: false,
      state: stale ? "reload" : info ? "saved" : "idle", tags: info ? info.tags || [] : [], favorite: !!(info && info.is_favorite),
      open: false, msg: "", err: false, code: "", confirmRemove: false, flash: "", render: () => {},
    };

    const host = h("div", { class: "va-host" });
    host.style.cssText = "position:absolute;top:8px;right:44px;z-index:2147483000;";
    const root = host.attachShadow({ mode: "open" });
    adopt(root, CARD_CSS);

    const versions = h("span", { class: "pill chip" });
    const days = h("span", { class: "pill chip" });
    const save = h("button", { class: "pill save", type: "button" });
    const tagsBox = h("div", { class: "tags" });
    const input = h("input", { class: "add", type: "text", placeholder: "Añadir etiqueta", maxlength: "60", enterkeyhint: "done" });
    const sugs = h("div", { class: "sugs" });
    const fav = h("button", { class: "ib fav", type: "button", title: "Favorito" }, icon("star", 17));
    const refresh = h("button", { class: "ib", type: "button", title: "Actualizar datos" }, icon("refresh", 16));
    const del = h("button", { class: "ib del", type: "button", title: "Quitar del CRM" });
    const diag = h("button", { class: "ib", type: "button", title: "Copiar diagnóstico" }, icon("info", 16));
    const foot = h("div", { class: "foot" }, fav, refresh, h("span", { class: "spacer" }), diag, del);
    const msg = h("div", { class: "msg" });
    const connect = h("button", { class: "cta", type: "button" }, icon("key", 15), "Conectar llave");
    const panel = h("div", { class: "panel" }, tagsBox, sugs, foot, msg, connect);
    root.append(h("div", { class: "wrap" }, h("div", { class: "bar" }, versions, days, save), panel));

    entry.host = host;
    entry.render = () => {
      const saved = entry.state === "saved";

      versions.hidden = !entry.versions;
      if (entry.versions) {
        versions.replaceChildren(icon("layers", 13), `${entry.versions}`);
        versions.title = `${entry.versions} anuncios con este mismo creativo`;
      }
      days.hidden = !entry.dur;
      if (entry.dur) {
        days.replaceChildren(icon(entry.dur.ended ? "ended" : entry.dur.long ? "flame" : "clock", 13), entry.dur.text);
        days.dataset.tone = entry.dur.long ? "long" : entry.dur.ended ? "ended" : "";
        days.title = entry.dur.ended ? `Ya no está activo · corrió ${entry.dur.text}` : entry.dur.long ? `Más de ${P.LONG_RUNNING_DAYS} días corriendo` : "Días corriendo";
      }

      save.dataset.state = entry.state;
      save.dataset.fav = String(saved && entry.favorite);
      save.title = entry.state === "reload" ? "La extensión se actualizó: recarga la página"
        : saved ? "Etiquetas y opciones" : "Guardar en el CRM";
      if (entry.state === "saving") save.replaceChildren(h("span", { class: "spin" }), "Guardando");
      else if (saved) save.replaceChildren(icon("check", 14), "Guardado", h("span", { class: "mini-star" }, icon("star", 12)));
      else if (entry.state === "reload") save.replaceChildren(icon("refresh", 13), "Recargar");
      else if (entry.state === "error") save.replaceChildren(icon("refresh", 13), "Reintentar");
      else save.replaceChildren(icon("bookmark", 13), "Guardar");

      panel.hidden = !entry.open;
      tagsBox.hidden = sugs.hidden = foot.hidden = !saved;
      if (saved) {
        tagsBox.replaceChildren(
          ...entry.tags.map((t) => {
            const x = h("button", { type: "button", title: "Quitar etiqueta" }, icon("x", 12));
            x.addEventListener("click", (e) => { e.preventDefault(); removeTag(entry, t); });
            return h("span", { class: "tag" }, t, x);
          }),
          input,
        );
        const list = P.suggestTags({ applied: entry.tags, search: P.searchTag(location.href), recent: recentTags, crm: crmTags }, 6);
        sugs.hidden = list.length === 0;
        sugs.replaceChildren(...list.map((t) => {
          const b = h("button", { class: "sug", type: "button" }, icon("plus", 12), t);
          b.addEventListener("click", (e) => { e.preventDefault(); addTags(entry, [t]); });
          return b;
        }));
        fav.dataset.on = String(entry.favorite);
        fav.title = entry.favorite ? "Quitar de favoritos" : "Favorito";
        del.dataset.confirm = String(entry.confirmRemove);
        del.replaceChildren(icon("trash", 16), ...(entry.confirmRemove ? ["¿Quitar?"] : []));
        refresh.classList.toggle("ok", entry.flash === "refreshed");
        refresh.replaceChildren(icon(entry.flash === "refreshed" ? "check" : "refresh", 16));
      }
      msg.textContent = entry.msg;
      msg.hidden = !entry.msg;
      msg.dataset.error = String(entry.err);
      connect.hidden = !(entry.code === "no-key" || entry.code === "bad-key");
    };

    const setMsg = (text, err = false, code = "") => { entry.msg = text; entry.err = err; entry.code = code; };
    const fail = (r) => { setMsg(r.error || "No se pudo guardar.", true, r.code || ""); entry.open = true; };

    save.addEventListener("click", async (e) => {
      e.preventDefault();
      if (entry.state === "saving") return;
      if (stale || entry.state === "reload") { location.reload(); return; }
      if (entry.state === "saved") { entry.open = !entry.open; entry.confirmRemove = false; setMsg(""); entry.render(); return; }
      entry.state = "saving"; entry.open = false; setMsg(""); entry.render();
      const search = P.searchTag(location.href); // lo que buscaste queda como etiqueta
      const { r, ad } = await saveAd(entry, { withThumb: true, tags: search ? [search] : [] });
      if (r.ok) {
        entry.state = "saved"; entry.open = true;
        if (ad.media.length === 0) setMsg("No se leyó la imagen del anuncio.", true);
        else if (r.thumb === false) setMsg("Guardado sin miniatura.", true);
        loadCrmTags().then(() => entry.render());
      } else if (r.code === "reload") {
        entry.state = "reload"; // markStale ya pasó todas las tarjetas a «Recargar»
      } else {
        entry.state = "error"; fail(r);
      }
      entry.render();
    });

    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === ",") {
        e.preventDefault();
        const tags = P.parseTagInput(input.value);
        input.value = "";
        addTags(entry, tags).then(() => input.focus());
      } else if (e.key === "Backspace" && !input.value && entry.tags.length) {
        removeTag(entry, entry.tags[entry.tags.length - 1]).then(() => input.focus());
      } else if (e.key === "Escape") {
        entry.open = false; entry.render();
      }
    });

    fav.addEventListener("click", async (e) => {
      e.preventDefault();
      const next = !entry.favorite;
      entry.favorite = next; entry.render();
      const { r } = await saveAd(entry, { favorite: next });
      if (!r.ok) { entry.favorite = !next; fail(r); entry.render(); }
    });

    refresh.addEventListener("click", async (e) => {
      e.preventDefault();
      refresh.replaceChildren(h("span", { class: "spin" }));
      const { r, ad } = await saveAd(entry, { withThumb: true });
      if (r.ok) {
        setMsg(ad.media.length === 0 ? "No se leyó la imagen del anuncio." : "", ad.media.length === 0);
        entry.flash = "refreshed";
        setTimeout(() => { entry.flash = ""; entry.render(); }, 1600);
      } else fail(r);
      entry.render();
    });

    del.addEventListener("click", async (e) => {
      e.preventDefault();
      if (!entry.confirmRemove) {
        entry.confirmRemove = true; entry.render();
        setTimeout(() => { if (entry.confirmRemove) { entry.confirmRemove = false; entry.render(); } }, 3000);
        return;
      }
      entry.confirmRemove = false;
      const r = await send({ action: "remove", ad_library_id: id });
      if (r.ok) {
        savedInfo.delete(id);
        for (const other of entriesOf(id)) {
          Object.assign(other, { state: "idle", open: false, tags: [], favorite: false, msg: "" });
          other.render();
        }
      } else { fail(r); entry.render(); }
    });

    diag.addEventListener("click", async (e) => {
      e.preventDefault();
      const info = {
        extension: chrome.runtime.getManifest().version,
        page: location.href.slice(0, 200),
        id,
        read: X.extractAd(card, id),
        badges: X.readBadges(card),
        saved: savedInfo.get(id) || null,
        lines: X.linesOf(card).slice(0, 70),
        images: Array.from(card.querySelectorAll("img")).slice(0, 15).map((i) => ({ src: (i.currentSrc || i.src).slice(0, 140), w: i.width, naturalW: i.naturalWidth, alt: (i.alt || "").slice(0, 40) })),
        videos: Array.from(card.querySelectorAll("video")).slice(0, 5).map((v) => ({ src: (v.currentSrc || v.src || "").slice(0, 140), poster: (v.poster || "").slice(0, 140) })),
        links: Array.from(card.querySelectorAll("a[href]")).slice(0, 25).map((a) => ({ href: a.href.slice(0, 180), text: (a.textContent || "").trim().slice(0, 40) })),
      };
      try { await navigator.clipboard.writeText(JSON.stringify(info, null, 2)); setMsg("Diagnóstico copiado: pégalo en el chat."); }
      catch { setMsg("No se pudo copiar el diagnóstico.", true); }
      entry.render();
    });

    connect.addEventListener("click", (e) => { e.preventDefault(); send({ action: "options" }); });
    isolate(host);
    entry.render();
    return entry;
  }

  async function addTags(entry, tags) {
    const fresh = tags.filter((t) => t && !entry.tags.includes(t));
    if (fresh.length === 0) return;
    const before = entry.tags;
    entry.tags = [...entry.tags, ...fresh]; // se ve al instante; si el CRM falla, se deshace
    entry.msg = ""; entry.render();
    rememberTags(fresh);
    const { r } = await saveAd(entry, { tags: fresh });
    if (!r.ok) { entry.tags = before; entry.msg = r.error || "No se pudo guardar."; entry.err = true; entry.render(); }
  }

  async function removeTag(entry, tag) {
    const before = entry.tags;
    entry.tags = entry.tags.filter((t) => t !== tag);
    entry.render();
    const { r } = await saveAd(entry, { untag: [tag] });
    if (!r.ok) { entry.tags = before; entry.msg = r.error || "No se pudo guardar."; entry.err = true; entry.render(); }
  }

  /** Días corriendo, versiones y estado. Si el texto de la tarjeta aún no cargó, se reintenta en cada pasada durante 30 s. */
  function updateBadges(entry) {
    if (entry.dur || Date.now() - entry.born > BADGE_RETRY_MS) return;
    const b = X.readBadges(entry.card);
    entry.meta = b.meta;
    if (b.versions) entry.versions = b.versions;
    if (b.dur || b.versions) { entry.dur = b.dur; entry.render(); }
  }

  /** Con «+90 días» encendido, los anuncios que no pasan de 90 días (o sin fecha) quedan atenuados. */
  function applyDim(entry) {
    const dim = onlyWinners && !(entry.dur && entry.dur.long);
    if (dim === entry.dimmed) return;
    entry.dimmed = dim;
    const s = entry.card.style;
    s.transition = "opacity .2s ease, filter .2s ease";
    s.opacity = dim ? "0.2" : "";
    s.filter = dim ? "grayscale(1)" : "";
  }

  // ─── Mantener al día lo guardado ───────────────────────────────────────────

  function queueRefresh(entry) {
    if (refreshedIds.has(entry.id) || entry.state !== "saved") return;
    if (!entry.meta) entry.meta = X.readBadges(entry.card).meta;
    if (!P.needsRefresh(savedInfo.get(entry.id), entry.meta, Date.now())) return;
    refreshedIds.add(entry.id); // una vez por visita
    refreshQueue.push(entry);
    pumpRefresh();
  }

  function pumpRefresh() {
    if (refreshTimer || refreshQueue.length === 0) return;
    refreshTimer = setTimeout(async () => {
      const entry = refreshQueue.shift();
      if (entry && entry.card.isConnected && entry.state === "saved") {
        const info = savedInfo.get(entry.id);
        await saveAd(entry, { withThumb: !(info && info.has_thumb) }); // solo URLs y estado: nunca toca etiquetas ni favorito
      }
      refreshTimer = 0;
      pumpRefresh();
    }, REFRESH_GAP_MS);
  }

  // ─── Barra flotante ────────────────────────────────────────────────────────

  const dockHost = h("div", { class: "va-dock" });
  dockHost.style.cssText = "position:fixed;right:20px;bottom:20px;z-index:2147483001;";
  const dockRoot = dockHost.attachShadow({ mode: "open" });
  adopt(dockRoot, DOCK_CSS);
  const toggle = h("button", { class: "switch", type: "button", role: "switch", "aria-checked": "false", title: "Atenuar los que llevan menos de 90 días" },
    h("span", { class: "ic" }, icon("flame", 15)), `+${P.LONG_RUNNING_DAYS} días`, h("span", { class: "track" }));
  const count = h("span", { class: "count", title: `Con más de ${P.LONG_RUNNING_DAYS} días / en pantalla` });
  const status = h("span", { class: "status" }, h("span", { class: "dot" }));
  const connectBtn = h("button", { class: "connect", type: "button" }, icon("key", 14), "Conectar");
  dockRoot.append(h("div", { class: "dock" }, toggle, count, status, connectBtn));
  isolate(dockHost);

  function renderDock() {
    toggle.setAttribute("aria-checked", String(onlyWinners));
    let winners = 0;
    for (const e of entries) if (e.dur && e.dur.long) winners++;
    count.replaceChildren(h("b", { text: String(winners) }), ` / ${entries.size}`);
    const needsKey = connection === "no-key" || connection === "bad-key";
    connectBtn.hidden = !needsKey;
    status.hidden = needsKey;
    status.dataset.s = stale ? "offline" : connection;
    status.title = stale ? "La extensión se actualizó: recarga la página"
      : { ok: "Conectado al CRM", offline: "Sin conexión con el CRM", unknown: "Conectando…" }[connection] || "";
    connectBtn.title = connection === "bad-key" ? "La llave ya no sirve: crea otra en el CRM" : "Pega tu llave del CRM";
  }

  toggle.addEventListener("click", (e) => {
    e.preventDefault();
    onlyWinners = !onlyWinners;
    store.set({ vaOnlyWinners: onlyWinners });
    for (const entry of entries) applyDim(entry);
    renderDock();
  });
  connectBtn.addEventListener("click", (e) => { e.preventDefault(); send({ action: "options" }); });

  // ─── Colocar los controles ─────────────────────────────────────────────────

  function mount(entry) {
    const { card, host } = entry;
    if (host.parentNode !== card) {
      if (getComputedStyle(card).position === "static") card.style.position = "relative";
      card.appendChild(host);
    }
  }

  function scan() {
    scanTimer = 0;
    if (document.hidden) return;
    if (!dockHost.isConnected && document.body) document.body.appendChild(dockHost);
    for (const entry of [...entries]) {
      if (!entry.card.isConnected) { entries.delete(entry); continue; } // la página recicló la tarjeta
      mount(entry); // React pudo quitarnos el botón al repintar
      updateBadges(entry);
      applyDim(entry);
    }
    const anchors = X.findAnchors(document);
    for (const a of anchors) {
      const card = X.findCard(a, anchors, document);
      if (!card) continue; // todavía no cargó la imagen: se reintenta en el próximo cambio
      const known = byCard.get(card);
      if (known && known.id === a.id) continue;
      if (known) { known.host.remove(); entries.delete(known); }
      const entry = createEntry(card, a.id);
      byCard.set(card, entry);
      entries.add(entry);
      mount(entry);
      updateBadges(entry);
      applyDim(entry);
    }
    renderDock();
    checkPending();
  }

  async function checkPending() {
    if (connection === "no-key" || connection === "bad-key") return;
    const ids = [...new Set([...entries].map((e) => e.id))].filter((id) => !checkedIds.has(id));
    if (ids.length === 0) return;
    ids.forEach((id) => checkedIds.add(id));
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const r = await send({ action: "check", ids: chunk });
      noteConnection(r);
      if (!r.ok) { chunk.forEach((id) => checkedIds.delete(id)); return; } // se reintenta cuando vuelva la conexión o la llave
      for (const a of r.data.ads || []) applySaved(a.id, a);
      for (const id of r.data.saved || []) if (!savedInfo.has(id)) applySaved(id, {}); // respuesta antigua sin detalle
    }
    for (const e of entries) if (savedInfo.has(e.id)) queueRefresh(e);
  }

  const schedule = () => { if (!scanTimer) scanTimer = setTimeout(scan, 700); };

  const isOwn = (n) => n.nodeType === 1 && n.classList && (n.classList.contains("va-host") || n.classList.contains("va-dock"));
  new MutationObserver((records) => {
    // Los cambios que hacemos nosotros mismos (poner o quitar un control) no deben disparar otra pasada.
    const external = records.some((r) => [...r.addedNodes, ...r.removedNodes].some((n) => !isOwn(n)) || (r.addedNodes.length === 0 && r.removedNodes.length === 0));
    if (external) schedule();
  }).observe(document.documentElement, { childList: true, subtree: true });

  // Un clic fuera cierra el panel abierto.
  document.addEventListener("click", (e) => {
    const path = e.composedPath();
    for (const entry of entries) {
      if (entry.open && !path.includes(entry.host)) { entry.open = false; entry.confirmRemove = false; entry.render(); }
    }
  }, true);

  document.addEventListener("visibilitychange", schedule);

  // Si pegas o cambias la llave en las opciones, la página se reconecta sola.
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.vadKey) { connection = "unknown"; checkedIds.clear(); init(); }
    });
  } catch { /* contexto invalidado */ }

  async function init() {
    const saved = await store.get(["vaOnlyWinners", "vaRecentTags"]);
    onlyWinners = saved.vaOnlyWinners === true;
    recentTags = Array.isArray(saved.vaRecentTags) ? saved.vaRecentTags.slice(0, 8) : [];
    const r = await send({ action: "ping" });
    noteConnection(r);
    if (r.ok) loadCrmTags();
    renderDock();
    schedule();
  }

  renderDock();
  init();
})();
