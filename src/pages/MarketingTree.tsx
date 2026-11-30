import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import AcrosoftLogo from "@/components/shared/AcrosoftLogo";
import { GoogleLogo, MetaLogo } from "@/components/shared/PartnerBadgeLogos";
import PhoneInput from "@/components/shared/PhoneInput";
import WhatsAppIcon from "@/components/shared/WhatsAppIcon";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ChainsawIcon, FacebookLogo, InstagramLogo, TreeIcon, UsFlagIcon } from "@/components/marketing-tree/MarketingTreeIcons";
import { MT_CSS, MT_FONT_HREF } from "@/components/marketing-tree/marketingTreeStyles";
import { CT_CSS } from "@/components/estimados/consultoriaTreeStyles";
import { EST_CSS } from "@/components/estimados/estimadosStyles";
import { EST_CSS_EXTRA } from "@/components/estimados/estimadosStylesExtra";
import { WT_CSS } from "@/components/website-tree/websiteTreeStyles";
import {
  MARKETING_TREE_COMPARISON, MARKETING_TREE_DIAL, MARKETING_TREE_FN, MARKETING_TREE_PIXEL_ID, buildMarketingTreeBody, emptyMarketingTreeForm,
  marketingTreeEventParams, marketingTreeWhatsappUrl, validateMarketingTreeForm,
} from "@/lib/marketingTreeConfig";
import type { MarketingTreeForm } from "@/lib/marketingTreeConfig";
import { isEstimadosPreview } from "@/lib/estimadosPreview";
import { initMetaPixel, trackMetaEvent } from "@/lib/metaPixel";
import { addNoindex } from "@/lib/piscinasFunnel";
import { uuid } from "@/lib/uuid";

// /marketing-tree — landing de UNA sola pantalla (sin scroll) para dueños de negocios de tree service en EE.UU.: titular, tabla «Otras agencias VS Agencia
// de Resultados» y un botón que abre un formulario de 1 paso. El pedido va a la Edge Function `marketing-tree-request` (contacto en el CRM del superadmin
// con la etiqueta marketing-tree + aviso push) y después la persona confirma por WhatsApp con sus datos ya escritos.
// Vista previa sin enviar nada: `?demo=1` (desarrollo) o `?demo=<ESTIMADOS_PREVIEW_KEY>` (producción). Nace con noindex como las demás landings.

const PAGE_TITLE = "Anuncios en Facebook y Google para Tree Service | 1 mes gratis";
const IS_DEMO = isEstimadosPreview();
const SEND_ERROR = "No pudimos enviar tus datos. Intenta de nuevo.";

const CrossIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>;
const CheckIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.500l5 5L20 6.500" /></svg>;

/** Respuesta de la Edge Function marketing-tree-request. */
interface FnJson { ok?: boolean; already?: boolean; error?: string }

async function callFn(body: unknown): Promise<{ status: number; json: FnJson | null }> {
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${MARKETING_TREE_FN}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
    body: JSON.stringify(body),
  });
  let json: FnJson | null = null;
  try { json = await res.json() as FnJson; } catch { /* sin cuerpo */ }
  return { status: res.status, json };
}

const MarketingTree = () => {
  const [form, setForm] = useState<MarketingTreeForm>(emptyMarketingTreeForm);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [confirmedWa, setConfirmedWa] = useState(false);
  /** Lead una sola vez, y solo si el pedido es nuevo (un correo repetido no cuenta como lead nuevo). */
  const leadSent = useRef(false);
  const newLead = useRef(false);

  useEffect(() => {
    document.title = PAGE_TITLE;
    return addNoindex();
  }, []);

  useEffect(() => {
    if (IS_DEMO || !MARKETING_TREE_PIXEL_ID) return;
    initMetaPixel(MARKETING_TREE_PIXEL_ID);
    trackMetaEvent("PageView", undefined, undefined, MARKETING_TREE_PIXEL_ID);
    trackMetaEvent("ViewContent", marketingTreeEventParams(), uuid(), MARKETING_TREE_PIXEL_ID);
  }, []);

  useEffect(() => {
    if (!done || IS_DEMO || !MARKETING_TREE_PIXEL_ID || leadSent.current || !newLead.current) return;
    leadSent.current = true;
    try { trackMetaEvent("Lead", marketingTreeEventParams(), uuid(), MARKETING_TREE_PIXEL_ID); } catch { /* no crítico */ }
  }, [done]);

  const set = (k: keyof MarketingTreeForm, v: string) => { setForm((f) => ({ ...f, [k]: v })); setError(""); };
  const problem = validateMarketingTreeForm(form);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (problem) { setError(problem); return; }
    setError("");
    setBusy(true);
    try {
      if (IS_DEMO) { await new Promise((r) => setTimeout(r, 700)); }
      else {
        const r = await callFn(buildMarketingTreeBody(form));
        if (r.status === 429) throw new Error("Demasiados intentos. Prueba de nuevo en un rato.");
        if (r.status !== 200 || !r.json?.ok) throw new Error(r.json?.error ?? SEND_ERROR);
        newLead.current = !r.json.already;
      }
      setDone(true);
    } catch (err) {
      // Un fallo de red llega como TypeError en inglés («Failed to fetch»): se muestra el mensaje en español.
      setError(err instanceof Error && !(err instanceof TypeError) && err.message ? err.message : SEND_ERROR);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link href={MT_FONT_HREF} rel="stylesheet" />
      {!IS_DEMO && MARKETING_TREE_PIXEL_ID && (
        <noscript><img height="1" width="1" style={{ display: "none" }} src={`https://www.facebook.com/tr?id=${MARKETING_TREE_PIXEL_ID}&ev=PageView&noscript=1`} alt="" /></noscript>
      )}
      <style>{MT_CSS}</style>

      <main className="mt-root">
        <div className="mt-bg" aria-hidden="true" />
        <div className="mt-wrap">
          <div className="mt-icons">
            <TreeIcon />
            <ChainsawIcon />
            <UsFlagIcon />
          </div>

          <h1>Anuncios en Facebook y Google para tu Tree Service <span className="mt-free">1 MES GRATIS</span></h1>

          <ul className="mt-logos" aria-label="Plataformas donde anunciamos">
            <li><MetaLogo /></li>
            <li><GoogleLogo /></li>
            <li><FacebookLogo /></li>
            <li><InstagramLogo /></li>
          </ul>

          <p className="mt-sub">El primer mes no pagas nuestro trabajo: solo la publicidad, directo a las redes.</p>

          <table className="mt-table">
            <thead>
              <tr>
                <th scope="col" className="mt-others">Otras agencias</th>
                <th scope="col" className="mt-us"><div className="mt-brand"><AcrosoftLogo /></div><small>Agencia de resultados</small></th>
              </tr>
            </thead>
            <tbody>
              {MARKETING_TREE_COMPARISON.map((row) => (
                <tr key={row.us}>
                  <td className="mt-others"><div className="mt-cell"><CrossIcon /><span>{row.others}</span></div></td>
                  <td className="mt-us"><div className="mt-cell"><CheckIcon /><span>{row.us}</span></div></td>
                </tr>
              ))}
            </tbody>
          </table>

          <button type="button" className="mt-cta" onClick={() => setOpen(true)} aria-haspopup="dialog">
            <WhatsAppIcon />
            <span><b>Sí quiero más clientes</b><small>Gratis, sin contrato ni compromiso</small></span>
          </button>
        </div>
      </main>

      {/* Popup. Antes de enviar: el formulario. Después: la MISMA ventana de «Recibimos tu pedido» de /website-tree (con sus estilos, que solo se cargan ahí); no se
          cierra hasta que la persona toque el botón de WhatsApp. */}
      <Dialog open={open} onOpenChange={(o) => { if (!o && done && !confirmedWa) return; setOpen(o); }}>
        <DialogContent
          hideClose={done && !confirmedWa}
          className={`block gap-0 border-0 p-0 w-[calc(100%-24px)] max-h-[94dvh] overflow-y-auto rounded-2xl ${done ? "max-w-[480px] bg-[#F5F8F1]" : "max-w-[430px] bg-white"}`}
        >
          <DialogTitle className="sr-only">{done ? "Pedido recibido, falta confirmar" : "Sí quiero más clientes"}</DialogTitle>
          <DialogDescription className="sr-only">Formulario para empezar tu mes gratis de marketing. Al terminar, confirmas por WhatsApp.</DialogDescription>
          {done ? (
            <>
              <style>{EST_CSS + EST_CSS_EXTRA + CT_CSS + WT_CSS}</style>
              <div className="est-page ct wt wt-pop-body">
                <div className="wt-card">
                  <div className="ct-done" role="status" data-testid="marketing-pedido-recibido" style={{ border: 0, padding: "8px 0 0", boxShadow: "none" }}>
                    <span className="ct-done-ring" aria-hidden="true">
                      <svg viewBox="0 0 54 54" focusable="false">
                        <circle className="ct-ring-bg" cx="27" cy="27" r="23" />
                        <circle className="ct-ring-fg" cx="27" cy="27" r="23" pathLength={100} strokeDasharray="90 100" transform="rotate(-90 27 27)" />
                        <path className="ct-ring-clock" d="M27 16v11.5l7 4" />
                      </svg>
                    </span>
                    <h2>Recibimos tu pedido. Solo falta confirmar.</h2>
                    <div className="ct-prog" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={90} aria-label="Avance de tu pedido: 90 %"><div className="ct-prog-track"><i /></div></div>
                    <p><b>Toca el botón y envíanos el mensaje por WhatsApp</b> para confirmar tu pedido. Así sabemos que eres tú y coordinamos los detalles.</p>
                    <a className="ct-wa" data-testid="confirmar-whatsapp" href={marketingTreeWhatsappUrl(form)} target="_blank" rel="noopener noreferrer" onClick={() => setConfirmedWa(true)}>
                      <WhatsAppIcon className="ct-wa-ic" />Confirmar mi mes gratis
                    </a>
                    <ul>
                      <li>Te escribimos por WhatsApp para coordinar tu mes gratis.</li>
                      <li>Solo pagas la publicidad, directo a las redes.</li>
                      <li>Ve preparando tu logo, fotos y videos de tus trabajos.</li>
                    </ul>
                    {confirmedWa && <p className="wt-hint" style={{ marginTop: 12 }}>Si el mensaje no se abrió, escríbenos por WhatsApp y dinos tu nombre y el de tu negocio.</p>}
                    {confirmedWa && <button type="button" className="ct-done-close" onClick={() => setOpen(false)}>Cerrar</button>}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="mt-form">
              <h2>Sí quiero más clientes</h2>
              <p className="mt-lead">Déjanos tus datos para empezar tu mes gratis.</p>
              <form onSubmit={submit} noValidate>
                <label className="mt-field"><span>Nombre y Apellido</span>
                  <input className="mt-in" value={form.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" placeholder="Ej: Carlos Ramírez" maxLength={120} /></label>
                <label className="mt-field"><span>Nombre del Negocio</span>
                  <input className="mt-in" value={form.business} onChange={(e) => set("business", e.target.value)} autoComplete="organization" placeholder="Ej: Ramírez Tree Service" maxLength={120} /></label>
                <div className="mt-field" role="group" aria-label="Número de WhatsApp">
                  <span><WhatsAppIcon />Número de WhatsApp</span>
                  <div className="mt-tel"><PhoneInput value={form.whatsapp} onChange={(v) => set("whatsapp", v)} defaultDial={MARKETING_TREE_DIAL} placeholder="713 555 0101" /></div>
                </div>
                <label className="mt-field"><span>Correo Electrónico</span>
                  <input className="mt-in" type="email" inputMode="email" value={form.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" placeholder="tucorreo@ejemplo.com" maxLength={254} /></label>
                {error && <div className="mt-err" role="alert">{error}</div>}
                <button type="submit" className="mt-send" disabled={busy}>{busy ? "Enviando…" : "Enviar mis datos"}</button>
                <p className="mt-legal">Al enviar, aceptas que te contactemos por WhatsApp.</p>
              </form>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};

export default MarketingTree;
