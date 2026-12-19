// Funciones puras que interpretan el texto de un anuncio de la Biblioteca de Meta (español e inglés).
// Sin acceso a la página: así se prueban en vitest (src/lib/vaParse.test.ts) y el content script solo les pasa texto.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.VAParse = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const ID_RE = /(?:Library ID|ID de (?:la )?biblioteca|Identificador de (?:la )?biblioteca)\s*:?\s*(\d{5,25})/i;

  const MONTHS = {
    jan: 1, january: 1, ene: 1, enero: 1,
    feb: 2, february: 2, febrero: 2,
    mar: 3, march: 3, marzo: 3,
    apr: 4, april: 4, abr: 4, abril: 4,
    may: 5, mayo: 5,
    jun: 6, june: 6, junio: 6,
    jul: 7, july: 7, julio: 7,
    aug: 8, august: 8, ago: 8, agosto: 8,
    sep: 9, sept: 9, september: 9, set: 9, setiembre: 9, septiembre: 9,
    oct: 10, october: 10, octubre: 10,
    nov: 11, november: 11, noviembre: 11,
    dec: 12, december: 12, dic: 12, diciembre: 12,
  };

  const monthNumber = (word) => {
    const key = String(word).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\.$/, "");
    return MONTHS[key] || null;
  };

  const pad = (n) => String(n).padStart(2, "0");

  function toIso(y, m, d) {
    y = Number(y); m = Number(m); d = Number(d);
    if (!(y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
    const date = new Date(Date.UTC(y, m - 1, d));
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null; // 31 de febrero, etc.
    return `${y}-${pad(m)}-${pad(d)}`;
  }

  /** ID del anuncio en la Biblioteca, o null. */
  function extractLibraryId(text) {
    const m = ID_RE.exec(String(text || ""));
    return m ? m[1] : null;
  }

  /** Todas las fechas de un texto, en orden de aparición: «Dec 18, 2026», «18 dic 2026», «18 de diciembre de 2026», «2026-12-18». */
  function findDates(text) {
    const s = String(text || "");
    const found = [];
    let m;
    const dmy = /(\d{1,2})\s+(?:de\s+)?([A-Za-zÁÉÍÓÚáéíóúñÑ]{3,12})\.?,?\s+(?:de\s+)?(\d{4})/g;
    while ((m = dmy.exec(s))) {
      const mo = monthNumber(m[2]); const iso = mo && toIso(m[3], mo, m[1]);
      if (iso) found.push({ iso, index: m.index, end: m.index + m[0].length });
    }
    const mdy = /([A-Za-zÁÉÍÓÚáéíóúñÑ]{3,12})\.?\s+(\d{1,2}),?\s+(\d{4})/g;
    while ((m = mdy.exec(s))) {
      const mo = monthNumber(m[1]); const iso = mo && toIso(m[3], mo, m[2]);
      if (iso) found.push({ iso, index: m.index, end: m.index + m[0].length });
    }
    const isoRe = /(\d{4})-(\d{2})-(\d{2})/g;
    while ((m = isoRe.exec(s))) {
      const iso = toIso(m[1], m[2], m[3]);
      if (iso) found.push({ iso, index: m.index, end: m.index + m[0].length });
    }
    found.sort((a, b) => a.index - b.index);
    // Una misma fecha puede coincidir con dos patrones (p. ej. «dic 18, 2026» y «18, 2026»): se descartan las que se pisan.
    return found.filter((d, i) => i === 0 || d.index >= found[i - 1].end);
  }

  const START_WORDS = /(started running|running since|se empez[oó]|se public[oó]|publicando desde|desde el)/i;
  const INACTIVE_LINE = /^(inactive|inactivo|inactiva)$/i;
  const ACTIVE_LINE = /^(active|activo|activa)$/i;

  /**
   * Estado y fechas a partir de las líneas de texto del anuncio.
   * Devuelve { is_active, started_at, ended_at }:
   *  - is_active es true/false solo si la línea de estado se leyó entera («Active» / «Inactive»); si no, null (no se manda).
   *  - started_at/ended_at son null si no se pudieron leer.
   * Se mira solo la zona cercana a la línea del ID: el texto del propio anuncio puede mencionar otras fechas o la palabra «active».
   */
  function parseMeta(lines) {
    const list = (lines || []).map((l) => String(l).trim()).filter(Boolean);
    const idIdx = list.findIndex((l) => ID_RE.test(l));
    const from = idIdx >= 0 ? Math.max(0, idIdx - 6) : 0;
    const to = idIdx >= 0 ? idIdx + 4 : 10; // la cabecera del anuncio (estado, ID, fechas) queda antes del texto del anunciante
    const zone = list.slice(from, to);

    // El estado se acepta solo como línea completa: «Active» a secas, nunca una palabra dentro de otro texto.
    const is_active = zone.some((l) => INACTIVE_LINE.test(l)) ? false : zone.some((l) => ACTIVE_LINE.test(l)) ? true : null;

    // Las líneas de fecha son cortas; un párrafo largo del anuncio nunca cuenta.
    const short = zone.filter((l) => l.length <= 80);
    let started_at = null, ended_at = null;
    const rangeLine = short.find((l) => findDates(l).length >= 2);
    const startLine = short.find((l) => START_WORDS.test(l) && findDates(l).length > 0);
    if (rangeLine) {
      const d = findDates(rangeLine);
      started_at = d[0].iso; ended_at = d[1].iso;
    } else if (startLine) {
      started_at = findDates(startLine)[0].iso;
    } else {
      const withDate = short.find((l) => findDates(l).length > 0);
      if (withDate) started_at = findDates(withDate)[0].iso;
    }
    if (is_active === true) ended_at = null;
    return { is_active, started_at, ended_at };
  }

  /** Destino real de un link de salida de Facebook (https://l.facebook.com/l.php?u=<destino>); si ya es directo, lo devuelve; si es de Facebook, ''. */
  function decodeLandingUrl(href) {
    try {
      const u = new URL(href);
      if (/(^|\.)facebook\.com$/.test(u.hostname) || /(^|\.)fb\.com$/.test(u.hostname)) {
        if (/^l[m]?\.facebook\.com$/.test(u.hostname)) {
          const target = u.searchParams.get("u");
          return target && /^https?:\/\//i.test(target) ? target : "";
        }
        return "";
      }
      return /^https?:$/.test(u.protocol) ? u.toString() : "";
    } catch { return ""; }
  }

  const PLATFORMS = [
    ["facebook", /facebook/i], ["instagram", /instagram/i], ["messenger", /messenger/i],
    ["audience network", /audience network|red de audiencia/i], ["threads", /threads/i], ["whatsapp", /whatsapp/i],
  ];

  /** Plataformas nombradas en etiquetas de accesibilidad o títulos («Facebook», «Instagram»…), sin repetir. */
  function platformsFromLabels(labels) {
    const out = [];
    for (const label of labels || []) {
      for (const [name, re] of PLATFORMS) if (re.test(String(label)) && !out.includes(name)) out.push(name);
    }
    return out;
  }

  /** Misma normalización de etiquetas que la Edge Function y el CRM (más: sin comillas alrededor). */
  function normalizeTag(raw) {
    return String(raw || "").trim().replace(/^["'“”«»]+|["'“”«»]+$/g, "").trim().toLowerCase().replace(/\s+/g, " ").slice(0, 40).trim();
  }

  /** Etiquetas escritas por la persona: «Gancho, Antes y después» → ["gancho", "antes y después"]. */
  function parseTagInput(raw) {
    const seen = new Set();
    for (const part of String(raw || "").split(/[,;\n]/)) {
      const t = normalizeTag(part);
      if (t) seen.add(t);
    }
    return [...seen].slice(0, 30);
  }

  /** Lo que buscaste en la Biblioteca (?q=tree service) como etiqueta. Vacío en la página de un anunciante o de un anuncio suelto. */
  function searchTag(href) {
    try {
      const u = new URL(href);
      if (!/\/ads\/library/.test(u.pathname)) return "";
      if (u.searchParams.get("view_all_page_id") || u.searchParams.get("id")) return "";
      return normalizeTag(u.searchParams.get("q") || "");
    } catch { return ""; }
  }

  /** Sugerencias al etiquetar: la búsqueda, luego las últimas que usaste, luego las del CRM; sin repetir ni las ya puestas. */
  function suggestTags(opts, max) {
    const o = opts || {};
    const skip = new Set((o.applied || []).map(normalizeTag));
    const out = [];
    for (const raw of [o.search || "", ...(o.recent || []), ...(o.crm || [])]) {
      const t = normalizeTag(raw);
      if (t && !skip.has(t) && !out.includes(t)) out.push(t);
      if (out.length >= (max || 6)) break;
    }
    return out;
  }

  // ── Versiones del mismo creativo ────────────────────────────────────────────

  const VERSIONS_RE = [
    /^(\d[\d.,]*)\s+ads?\s+uses?\s+this\s+creative/i,
    /^(\d[\d.,]*)\s+anuncios?\s+usan?\s+(?:este|esta|el mismo|la misma)/i,
  ];

  /** «12 ads use this creative and text» → 12. null si no aparece o es 1 (no es señal de nada). */
  function versionsCount(lines) {
    for (const line of lines || []) {
      const t = String(line).trim();
      for (const re of VERSIONS_RE) {
        const m = re.exec(t);
        if (m) {
          const n = Number(m[1].replace(/[.,]/g, ""));
          return n >= 2 && n < 1000000 ? n : null;
        }
      }
    }
    return null;
  }

  // ── Mantener al día lo guardado ─────────────────────────────────────────────

  /** Las URLs de imagen/video de Meta caducan en días: se renuevan si tienen más de esto. */
  const REFRESH_AFTER_MS = 3 * 86400000;

  /**
   * ¿Hay que renovar un anuncio YA guardado que está a la vista? Sí si sus URLs son viejas, si cambió su estado
   * (activo ↔ terminado) o si se guardó sin miniatura. info = lo que devuelve «check»; meta = lo leído en la página.
   */
  function needsRefresh(info, meta, now) {
    if (!info) return false;
    const age = (now || Date.now()) - Date.parse(info.refreshed_at || "");
    if (!(age < REFRESH_AFTER_MS)) return true; // también si la fecha falta o no se entiende
    if (meta && typeof meta.is_active === "boolean" && meta.is_active !== info.is_active) return true;
    return !info.has_thumb;
  }

  // ── Cuánto lleva corriendo ──────────────────────────────────────────────────

  /** Pasado este número de días un anuncio se remarca: si sigue vivo después de tanto, casi seguro le está funcionando. */
  const LONG_RUNNING_DAYS = 90;

  const dayNumber = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    return m ? Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000) : null;
  };
  const plural = (n) => (n === 1 ? "1 día" : `${n} días`);

  /**
   * Lo que se pinta junto al botón: { days, long, ended, text } o null si no se conoce la fecha de inicio.
   * Misma cuenta que el tablero del CRM (hoy − inicio; en un anuncio terminado, fin − inicio).
   * `meta` es lo que devuelve parseMeta (o el anuncio ya leído): { is_active, started_at, ended_at }.
   */
  function durationChip(meta, now) {
    const start = dayNumber(meta && meta.started_at);
    if (start === null) return null;
    const d = now || new Date();
    const today = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
    const endDay = meta.ended_at ? dayNumber(meta.ended_at) : null;
    // Con el estado ilegible, una fecha de fin visible basta para saber que ya terminó.
    const ended = meta.is_active === false || (meta.is_active == null && endDay !== null);
    const days = Math.max(0, (ended && endDay !== null ? endDay : today) - start);
    const span = days === 0 ? "hoy" : plural(days);
    return { days, long: days > LONG_RUNNING_DAYS, ended, text: span }; // «terminado» lo dice el icono y el color, no el texto
  }

  return { extractLibraryId, findDates, parseMeta, decodeLandingUrl, platformsFromLabels, parseTagInput, normalizeTag, searchTag, suggestTags, versionsCount, needsRefresh, REFRESH_AFTER_MS, durationChip, LONG_RUNNING_DAYS, ID_RE };
});
