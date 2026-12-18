// Visual Ads — botón «Guardar» sobre cada anuncio de la Biblioteca de Anuncios de Meta.
// Un anuncio a la vez, siempre por un clic tuyo: nunca guarda nada solo ni en lote.
// La lectura del anuncio está en extract.js; la conversación con el CRM, en background.js.
(function () {
  "use strict";
  if (window.__vaLoaded) return;
  window.__vaLoaded = true;
  const X = window.VAExtract;
  const P = window.VAParse;
  if (!X || !P) return;

  const entries = new Set();        // un registro por tarjeta de anuncio con botón
  const byCard = new WeakMap();     // tarjeta → registro
  const savedIds = new Set();       // IDs que el CRM ya tiene
  const checkedIds = new Set();     // IDs ya consultados (una sola vez por ID, para no repetir peticiones)
  let scanTimer = 0;

  const send = (msg) =>
    new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: "va", ...msg }, (res) => {
          if (chrome.runtime.lastError) return resolve({ ok: false, error: "La extensión se actualizó: recarga esta página." });
          resolve(res || { ok: false, error: "La extensión no respondió." });
        });
      } catch {
        resolve({ ok: false, error: "La extensión se actualizó: recarga esta página." });
      }
    });

  // ─── Estilos y piezas del botón (Shadow DOM: la página no los toca y ellos no tocan la página) ───

  const CSS = `
    :host { all: initial; }
    [hidden] { display: none !important; }
    .wrap { font: 600 12px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #fff; text-align: right; }
    .bar { display: flex; justify-content: flex-end; align-items: center; gap: 6px; }
    .chip { box-sizing: border-box; background: rgba(17,24,39,.9); color: #fff; border-radius: 999px; padding: 7px 11px;
      box-shadow: 0 2px 8px rgba(0,0,0,.35); font: inherit; white-space: nowrap; }
    .chip[data-ended="true"] { background: rgba(75,85,99,.92); }
    .chip[data-long="true"] { background: #f59e0b; color: #1f1300; }
    .main { all: unset; box-sizing: border-box; cursor: pointer; display: inline-block; background: #0f766e; color: #fff;
      border-radius: 999px; padding: 7px 12px; box-shadow: 0 2px 8px rgba(0,0,0,.35); font: inherit; }
    .main:hover { background: #0d9488; }
    .main[data-state="saved"] { background: #115e59; }
    .main[data-state="error"] { background: #b91c1c; }
    .main[data-state="saving"] { opacity: .7; cursor: progress; }
    .pop { margin-top: 6px; background: #111827; border-radius: 12px; padding: 10px; width: 250px; text-align: left;
      box-shadow: 0 8px 24px rgba(0,0,0,.4); display: grid; gap: 8px; }
    .row { display: flex; gap: 6px; align-items: center; }
    input { all: unset; box-sizing: border-box; flex: 1; min-width: 0; background: #1f2937; color: #fff; border-radius: 8px;
      padding: 7px 9px; font: 500 13px/1.2 system-ui, sans-serif; }
    input::placeholder { color: #9ca3af; }
    .ico { all: unset; box-sizing: border-box; cursor: pointer; width: 30px; height: 30px; display: grid; place-items: center;
      background: #1f2937; border-radius: 8px; font-size: 15px; }
    .ico:hover { background: #374151; }
    .star[data-on="true"] { color: #fbbf24; }
    .links { justify-content: space-between; }
    .link { all: unset; cursor: pointer; font: 500 11px/1.2 system-ui, sans-serif; color: #9ca3af; }
    .link:hover { color: #fff; }
    .link.danger:hover, .link.danger[data-confirm="true"] { color: #f87171; }
    .msg { font: 500 12px/1.35 system-ui, sans-serif; color: #d1d5db; word-break: break-word; }
    .msg[data-error="true"] { color: #fca5a5; }
  `;

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else el.setAttribute(k, v);
    }
    for (const kid of kids) el.append(kid);
    return el;
  }

  function createEntry(card, id) {
    const entry = { id, card, host: null, state: savedIds.has(id) ? "saved" : "idle", open: false, favorite: false, msg: "", err: false, code: "", confirmRemove: false, dur: null, born: Date.now(), render: () => {} };

    const host = h("div", { class: "va-host" });
    host.style.cssText = "position:absolute;top:8px;right:44px;z-index:2147483000;";
    const root = host.attachShadow({ mode: "open" });
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
      root.adoptedStyleSheets = [sheet]; // no depende de que la página deje poner <style> en línea
    } catch {
      root.append(h("style", { text: CSS }));
    }

    const chip = h("span", { class: "chip" });
    const main = h("button", { class: "main", type: "button" });
    const star = h("button", { class: "ico star", type: "button", title: "Favorito", text: "☆" });
    const input = h("input", { type: "text", placeholder: "etiquetas, separadas por coma", maxlength: "120" });
    const add = h("button", { class: "ico", type: "button", title: "Añadir etiquetas", text: "+" });
    const refresh = h("button", { class: "link", type: "button", text: "Actualizar datos" });
    const remove = h("button", { class: "link danger", type: "button", text: "Quitar" });
    const diag = h("button", { class: "link", type: "button", text: "Diagnóstico" });
    const opts = h("button", { class: "link", type: "button", text: "Abrir opciones" });
    const msg = h("div", { class: "msg" });
    const tagRow = h("div", { class: "row" }, star, input, add);
    const linkRow = h("div", { class: "row links" }, refresh, remove, diag);
    const pop = h("div", { class: "pop" }, tagRow, linkRow, msg, opts);
    root.append(h("div", { class: "wrap" }, h("div", { class: "bar" }, chip, main), pop));

    entry.host = host;
    entry.render = () => {
      const saved = entry.state === "saved";
      main.textContent = { idle: "Guardar", saving: "Guardando…", saved: "Guardado ✓", error: "Reintentar" }[entry.state];
      main.dataset.state = entry.state;
      // Días corriendo: se ve en todos los anuncios, estén guardados o no; pasado el umbral (90 días) se remarca en ámbar.
      chip.hidden = !entry.dur;
      if (entry.dur) {
        chip.textContent = entry.dur.text;
        chip.dataset.long = String(entry.dur.long);
        chip.dataset.ended = String(entry.dur.ended);
        chip.title = entry.dur.long ? `Más de ${P.LONG_RUNNING_DAYS} días corriendo` : "Tiempo corriendo";
      }
      pop.hidden = !entry.open;
      tagRow.hidden = !saved;
      linkRow.hidden = !saved;
      star.dataset.on = String(entry.favorite);
      star.textContent = entry.favorite ? "★" : "☆";
      remove.textContent = entry.confirmRemove ? "¿Quitar? Toca otra vez" : "Quitar";
      remove.dataset.confirm = String(entry.confirmRemove);
      msg.textContent = entry.msg;
      msg.hidden = !entry.msg;
      msg.dataset.error = String(entry.err);
      opts.hidden = !(entry.code === "no-key" || entry.code === "bad-key");
    };

    const setMsg = (text, err = false, code = "") => { entry.msg = text; entry.err = err; entry.code = code; };
    const fail = (r) => { setMsg(r.error || "No se pudo guardar", true, r.code || ""); entry.open = true; };

    /** Guarda (o vuelve a guardar) este anuncio. withThumb = bajar y mandar la miniatura. */
    async function save(extra = {}, withThumb = true) {
      const ad = X.extractAd(card, id);
      const r = await send({
        action: "save",
        ad,
        thumbUrl: withThumb ? X.pickThumbSource(ad.media) : "",
        tags: extra.tags || [],
        is_favorite: extra.is_favorite === true,
      });
      return { r, ad };
    }

    main.addEventListener("click", async (e) => {
      e.preventDefault();
      if (entry.state === "saving") return;
      if (entry.state === "saved") { entry.open = !entry.open; entry.render(); return; }
      entry.state = "saving"; entry.open = false; setMsg(""); entry.render();
      const { r, ad } = await save();
      if (r.ok) {
        savedIds.add(id);
        entry.state = "saved"; entry.open = true;
        const notes = [];
        if (ad.media.length === 0) notes.push("No se leyó la imagen del anuncio.");
        else if (r.thumb === false) notes.push(`Sin miniatura${r.thumbWarn ? `: ${r.thumbWarn}` : ""}.`);
        setMsg(notes.join(" "), notes.length > 0);
      } else {
        entry.state = "error"; fail(r);
      }
      entry.render();
    });

    star.addEventListener("click", async (e) => {
      e.preventDefault();
      if (entry.favorite) { setMsg("Para quitar el favorito, hazlo desde el CRM."); entry.render(); return; }
      const { r } = await save({ is_favorite: true }, false);
      if (r.ok) { entry.favorite = true; setMsg(""); } else fail(r);
      entry.render();
    });

    const addTags = async () => {
      const tags = P.parseTagInput(input.value);
      if (tags.length === 0) return;
      const { r } = await save({ tags }, false);
      if (r.ok) { input.value = ""; setMsg(`Etiquetas: ${tags.join(", ")}`); } else fail(r);
      entry.render();
    };
    add.addEventListener("click", (e) => { e.preventDefault(); addTags(); });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addTags(); } });

    refresh.addEventListener("click", async (e) => {
      e.preventDefault();
      setMsg("Actualizando…"); entry.render();
      const { r, ad } = await save();
      if (r.ok) setMsg(ad.media.length === 0 ? "No se leyó la imagen del anuncio." : "Datos actualizados.", ad.media.length === 0);
      else fail(r);
      entry.render();
    });

    remove.addEventListener("click", async (e) => {
      e.preventDefault();
      if (!entry.confirmRemove) {
        entry.confirmRemove = true; entry.render();
        setTimeout(() => { entry.confirmRemove = false; entry.render(); }, 3000);
        return;
      }
      entry.confirmRemove = false;
      const r = await send({ action: "remove", ad_library_id: id });
      if (r.ok) {
        savedIds.delete(id);
        entry.state = "idle"; entry.open = false; entry.favorite = false; setMsg("");
      } else fail(r);
      entry.render();
    });

    diag.addEventListener("click", async (e) => {
      e.preventDefault();
      const info = {
        extension: chrome.runtime.getManifest().version,
        page: location.href.slice(0, 200),
        id,
        read: X.extractAd(card, id),
        duration: X.readDuration(card),
        lines: X.linesOf(card).slice(0, 70),
        images: Array.from(card.querySelectorAll("img")).slice(0, 15).map((i) => ({ src: (i.currentSrc || i.src).slice(0, 140), w: i.width, naturalW: i.naturalWidth, alt: (i.alt || "").slice(0, 40) })),
        videos: Array.from(card.querySelectorAll("video")).slice(0, 5).map((v) => ({ src: (v.currentSrc || v.src || "").slice(0, 140), poster: (v.poster || "").slice(0, 140) })),
        links: Array.from(card.querySelectorAll("a[href]")).slice(0, 25).map((a) => ({ href: a.href.slice(0, 180), text: (a.textContent || "").trim().slice(0, 40) })),
      };
      try { await navigator.clipboard.writeText(JSON.stringify(info, null, 2)); setMsg("Diagnóstico copiado: pégalo en el chat."); }
      catch { setMsg("No se pudo copiar el diagnóstico.", true); }
      entry.render();
    });

    opts.addEventListener("click", (e) => { e.preventDefault(); send({ action: "options" }); });

    // La tarjeta de Facebook es un enlace/zona clicable: nada de lo que se toque aquí debe llegarle.
    for (const type of ["click", "mousedown", "mouseup", "pointerdown", "pointerup", "keydown", "keyup", "keypress"]) {
      host.addEventListener(type, (e) => e.stopPropagation());
    }

    entry.render();
    return entry;
  }

  // ─── Colocar los botones ───────────────────────────────────────────────────

  function mount(entry) {
    const { card, host } = entry;
    if (host.parentNode !== card) {
      if (getComputedStyle(card).position === "static") card.style.position = "relative";
      card.appendChild(host);
    }
  }

  /** Lee los días corriendo. Si el texto de la tarjeta aún no cargó, se reintenta en cada pasada durante 30 s. */
  function updateDuration(entry) {
    if (entry.dur || Date.now() - entry.born > 30000) return;
    const dur = X.readDuration(entry.card);
    if (dur) { entry.dur = dur; entry.render(); }
  }

  function scan() {
    scanTimer = 0;
    if (document.hidden) return;
    for (const entry of [...entries]) {
      if (!entry.card.isConnected) { entries.delete(entry); continue; } // la página recicló la tarjeta
      mount(entry); // React pudo quitarnos el botón al repintar
      updateDuration(entry);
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
      updateDuration(entry);
    }
    checkPending();
  }

  async function checkPending() {
    const ids = [...new Set([...entries].map((e) => e.id))].filter((id) => !checkedIds.has(id));
    if (ids.length === 0) return;
    ids.forEach((id) => checkedIds.add(id));
    for (let i = 0; i < ids.length; i += 100) {
      const r = await send({ action: "check", ids: ids.slice(i, i + 100) });
      if (r.ok) for (const id of r.data.saved || []) savedIds.add(id);
    }
    for (const e of entries) if (savedIds.has(e.id) && e.state === "idle") { e.state = "saved"; e.render(); }
  }

  const schedule = () => { if (!scanTimer) scanTimer = setTimeout(scan, 700); };

  const isOwn = (n) => n.nodeType === 1 && n.classList && n.classList.contains("va-host");
  new MutationObserver((records) => {
    // Los cambios que hacemos nosotros mismos (poner o quitar un botón) no deben disparar otra pasada.
    const external = records.some((r) => [...r.addedNodes, ...r.removedNodes].some((n) => !isOwn(n)) || (r.addedNodes.length === 0 && r.removedNodes.length === 0));
    if (external) schedule();
  }).observe(document.documentElement, { childList: true, subtree: true });

  // Un clic fuera del botón cierra el panel abierto.
  document.addEventListener("click", (e) => {
    const path = e.composedPath();
    for (const entry of entries) {
      if (entry.open && !path.includes(entry.host)) { entry.open = false; entry.render(); }
    }
  }, true);

  document.addEventListener("visibilitychange", schedule);
  schedule();
})();
