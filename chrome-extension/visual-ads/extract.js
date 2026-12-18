// Lee un anuncio de la Biblioteca de Anuncios de Meta desde el DOM (sin tocar la página).
// No depende de clases CSS de Facebook (cambian sin aviso): parte del texto «Library ID: …», sube hasta la tarjeta
// que contiene su imagen/video y saca el resto del texto visible. Si Meta cambia el diseño, lo primero que hay que
// revisar es este archivo (y el botón «Copiar diagnóstico» del panel, que vuelca lo que se leyó).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(globalThis);
  else root.VAExtract = factory(root);
})(typeof self !== "undefined" ? self : this, function (g) {
  "use strict";

  const P = () => g.VAParse;

  const LABEL_ONLY = /^(Library ID|ID de (la )?biblioteca|Identificador de (la )?biblioteca)\s*:?$/i;
  const MEDIA_HOST = /(^|\.)(fbcdn\.net|fbsbx\.com|cdninstagram\.com)$/i;
  const SPONSOR_LINE = /^(sponsored|publicidad|patrocinado)$/i;
  const NOISE_LINE = [
    /^(see more|ver más|see less|ver menos)$/i,
    /^(see ad details|ver detalles del anuncio|see summary details|ver detalles del resumen)$/i,
    /^(open drop-?down|abrir lista desplegable|abrir menú desplegable)$/i,
    /^\d+ ads? use this creative and text/i,
    /^\d+ anuncios? usan? este (contenido|creativo)/i,
    /^this ad has multiple versions$/i,
    /^este anuncio tiene varias versiones$/i,
    /^(platforms|plataformas)$/i,
    /^\d{1,2}:\d{2}(\s*\/\s*\d{1,2}:\d{2})?$/, // tiempo del reproductor: «0:03 / 0:15»
  ];
  const CTA_LINE = new RegExp("^(" + [
    "learn more", "shop now", "sign up", "book now", "book travel", "get quote", "get a quote", "contact us", "download",
    "apply now", "send message", "send whatsapp message", "whatsapp message", "order now", "watch more", "watch video",
    "call now", "get offer", "get showtimes", "install now", "subscribe", "donate now", "listen now", "play game",
    "use app", "see menu", "request time", "get directions", "buy now", "buy tickets", "message", "send email",
    "más información", "comprar", "comprar ahora", "registrarte", "registrarse", "reservar", "reservar ahora",
    "contáctanos", "contactar", "enviar mensaje", "obtener cotización", "solicitar cotización", "llamar ahora",
    "descargar", "solicitar ahora", "suscribirte", "obtener oferta", "instalar ahora", "pedir ahora", "ver video", "usar la app",
  ].join("|") + ")$", "i");
  const DOMAIN_LINE = /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i;

  // ── Texto visible ──────────────────────────────────────────────────────────

  const BLOCK = /^(ADDRESS|ARTICLE|ASIDE|BLOCKQUOTE|BR|DIV|DL|FIELDSET|FOOTER|FORM|H[1-6]|HEADER|HR|LI|MAIN|NAV|OL|P|PRE|SECTION|TABLE|TR|UL|BUTTON|A)$/;

  /** Líneas de texto visible del elemento. Usa innerText (respeta lo que se ve); donde no existe (pruebas con jsdom), recorre los nodos. */
  function linesOf(el) {
    let raw;
    if (typeof el.innerText === "string") raw = el.innerText;
    else {
      const parts = [];
      const walk = (n) => {
        if (n.nodeType === 3) { parts.push(n.nodeValue); return; }
        if (n.nodeType !== 1 || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.tagName)) return;
        const block = BLOCK.test(n.tagName);
        if (block) parts.push("\n");
        for (const c of n.childNodes) walk(c);
        if (block) parts.push("\n");
      };
      walk(el);
      raw = parts.join("");
    }
    return raw.split("\n").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  }

  // ── Localizar anuncios en la página ────────────────────────────────────────

  /** Todos los «Library ID: …» visibles: [{ el, id }]. El número puede venir en el mismo nodo de texto o en el siguiente. */
  function findAnchors(doc) {
    const out = [];
    if (!doc || !doc.body) return out;
    const walker = doc.createTreeWalker(doc.body, 4 /* NodeFilter.SHOW_TEXT */);
    let pendingLabel = false;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const v = node.nodeValue;
      if (!v || v.length > 90) { pendingLabel = false; continue; }
      const t = v.trim();
      if (!t) continue; // los espacios entre nodos no rompen la pareja etiqueta + número
      const id = P().extractLibraryId(t);
      if (id) { out.push({ el: node.parentElement, id }); pendingLabel = false; continue; }
      if (pendingLabel && /^\d{5,25}$/.test(t)) { out.push({ el: node.parentElement, id: t }); pendingLabel = false; continue; }
      pendingLabel = LABEL_ONLY.test(t);
    }
    return out;
  }

  const sizeOf = (img) => {
    let rect = 0;
    try { rect = img.getBoundingClientRect().width; } catch { /* sin layout */ }
    return Math.max(img.naturalWidth || 0, img.width || 0, rect || 0);
  };

  function mediaHost(url) {
    try {
      const u = new URL(url);
      if (u.protocol !== "https:") return null;
      return MEDIA_HOST.test(u.hostname) ? u : null;
    } catch { return null; }
  }

  /** ¿Es la imagen del anuncio (y no el avatar, un emoji o un recurso de la interfaz)? */
  function isCreativeImg(img) {
    const src = img.currentSrc || img.src || "";
    const u = mediaHost(src);
    if (!u) return false;
    if (/^static\./i.test(u.hostname) || /^\/(rsrc\.php|images\/)/.test(u.pathname)) return false;
    return sizeOf(img) >= 120;
  }

  const hasCreative = (el) => !!el.querySelector("video") || Array.from(el.querySelectorAll("img")).some(isCreativeImg);

  const countAnchorsIn = (el, anchors) => anchors.reduce((n, a) => n + (a.el && el.contains(a.el) ? 1 : 0), 0);

  /**
   * Tarjeta del anuncio para un ID: el ancestro más chico que ya contiene su imagen/video, más hasta 2 niveles
   * mientras siga conteniendo ese único anuncio (para incluir el botón y el texto). null si todavía no cargó el creativo.
   */
  function findCard(anchor, anchors, doc) {
    const body = doc.body;
    let el = anchor.el;
    for (let level = 0; el && el !== body && level < 16; level++, el = el.parentElement) {
      if (countAnchorsIn(el, anchors) > 1) return null; // se pasó de la tarjeta sin encontrar su creativo
      if (hasCreative(el)) {
        let card = el;
        for (let extra = 0; extra < 2 && card.parentElement && card.parentElement !== body && countAnchorsIn(card.parentElement, anchors) === 1; extra++) {
          card = card.parentElement;
        }
        return card;
      }
    }
    return null;
  }

  // ── Leer los datos del anuncio ─────────────────────────────────────────────

  function extractMedia(card) {
    const out = [];
    const seen = new Set();
    const push = (item) => {
      const u = mediaHost(item.url);
      if (!u) return;
      const key = u.pathname; // el mismo archivo aparece en varias resoluciones con distinta query
      if (seen.has(key)) return;
      seen.add(key);
      out.push(item);
    };
    const posters = new Set();
    for (const v of card.querySelectorAll("video")) {
      const src = v.currentSrc || v.src || (v.querySelector("source") || {}).src || "";
      const poster = v.poster || "";
      if (poster && mediaHost(poster)) posters.add(mediaHost(poster).pathname);
      if (src && mediaHost(src)) push({ type: "video", url: src, ...(poster && mediaHost(poster) ? { poster } : {}) });
      else if (poster) push({ type: "image", url: poster }); // sin video reproducible (blob:), queda al menos el póster
    }
    for (const img of card.querySelectorAll("img")) {
      if (!isCreativeImg(img)) continue;
      const u = mediaHost(img.currentSrc || img.src);
      if (u && posters.has(u.pathname)) continue; // ya cuenta como póster de un video
      push({ type: "image", url: img.currentSrc || img.src });
    }
    return out.slice(0, 10);
  }

  const labelsOf = (card) => {
    const out = [];
    for (const el of card.querySelectorAll("[aria-label], [title], img[alt]")) {
      for (const a of ["aria-label", "title", "alt"]) { const v = el.getAttribute(a); if (v && v.length < 60) out.push(v); }
      if (out.length > 300) break;
    }
    return out;
  };

  function pageFromLinks(card) {
    let pageId = "", name = "";
    for (const a of card.querySelectorAll("a[href]")) {
      let u;
      try { u = new URL(a.href, "https://www.facebook.com"); } catch { continue; }
      if (!/(^|\.)facebook\.com$/.test(u.hostname)) continue;
      const viewAll = u.searchParams.get("view_all_page_id");
      const numeric = /^\/(\d{5,25})\/?$/.exec(u.pathname);
      const id = viewAll || (numeric && numeric[1]) || "";
      if (id && !pageId) {
        pageId = id;
        name = (a.textContent || "").trim() || (a.querySelector("img") || {}).alt || "";
      }
    }
    return { pageId, name: name.slice(0, 200) };
  }

  function landingFromLinks(card) {
    for (const a of card.querySelectorAll("a[href]")) {
      const url = P().decodeLandingUrl(a.href);
      if (!url) continue;
      try { if (/(^|\.)(instagram\.com|fb\.me|fb\.watch)$/i.test(new URL(url).hostname)) continue; } catch { continue; }
      return url;
    }
    return "";
  }

  /** Datos de UN anuncio (la tarjeta ya localizada con findCard). */
  function extractAd(card, id) {
    const lines = linesOf(card);
    const meta = P().parseMeta(lines);

    // Anunciante: la línea justo antes de «Sponsored»; si no hay, el nombre del link a su página.
    const links = pageFromLinks(card);
    const sponsorIdx = lines.findIndex((l) => SPONSOR_LINE.test(l));
    const nameFromText = sponsorIdx > 0 ? lines[sponsorIdx - 1] : "";
    const page_name = (nameFromText && nameFromText.length <= 120 ? nameFromText : links.name) || "";

    // Texto: entre «Sponsored» y el bloque del destino (dominio · titular · botón).
    const clean = lines.filter((l) => !NOISE_LINE.some((re) => re.test(l)));
    const sIdx = clean.findIndex((l) => SPONSOR_LINE.test(l));
    let ctaIdx = -1;
    for (let i = clean.length - 1; i > sIdx; i--) if (CTA_LINE.test(clean[i])) { ctaIdx = i; break; }
    const tail = clean.slice(sIdx + 1, ctaIdx >= 0 ? ctaIdx : clean.length);
    let bodyLines = tail, headline = "";
    const domainAt = tail.findIndex((l) => DOMAIN_LINE.test(l));
    if (domainAt >= 0) {
      bodyLines = tail.slice(0, domainAt);
      headline = tail[domainAt + 1] || "";
    } else if (ctaIdx >= 0 && tail.length >= 2) {
      bodyLines = tail.slice(0, -1);
      headline = tail[tail.length - 1];
    }

    const media = extractMedia(card);
    const videos = media.filter((m) => m.type === "video").length;
    const format = media.length > 1 ? "carousel" : videos === 1 ? "video" : "image";

    const ad = {
      ad_library_id: id,
      page_id: links.pageId,
      page_name,
      body: bodyLines.join("\n").slice(0, 5000),
      headline: headline.slice(0, 500),
      cta: ctaIdx >= 0 ? clean[ctaIdx] : "",
      landing_url: landingFromLinks(card),
      platforms: P().platformsFromLabels(labelsOf(card)),
      format,
      started_at: meta.started_at,
      ended_at: meta.ended_at,
      media,
    };
    if (meta.is_active !== null) ad.is_active = meta.is_active; // si no se pudo leer el estado, no se manda (no pisa lo guardado)
    return ad;
  }

  /** URL de la que sale la miniatura: la primera imagen, o el póster del primer video (en el orden en que aparecen). */
  function pickThumbSource(media) {
    for (const m of media || []) {
      if (m.type === "image") return m.url;
      if (m.poster) return m.poster;
    }
    return "";
  }

  /** Cuánto lleva (o llevó) corriendo el anuncio de esta tarjeta, leído del texto visible: ver durationChip en parse.js. */
  function readDuration(card, now) {
    return P().durationChip(P().parseMeta(linesOf(card)), now);
  }

  /** Todo lo que se pinta sobre la tarjeta con una sola lectura del texto: estado/fechas, días corriendo y versiones. */
  function readBadges(card, now) {
    const lines = linesOf(card);
    const meta = P().parseMeta(lines);
    return { meta, dur: P().durationChip(meta, now), versions: P().versionsCount(lines) };
  }

  return { linesOf, findAnchors, findCard, extractAd, readDuration, readBadges, pickThumbSource, isCreativeImg };
});
