import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import PhoneInput from "@/components/shared/PhoneInput";
import WhatsAppIcon from "@/components/shared/WhatsAppIcon";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { CT_CSS } from "@/components/estimados/consultoriaTreeStyles";
import { EST_CSS } from "@/components/estimados/estimadosStyles";
import { EST_CSS_EXTRA } from "@/components/estimados/estimadosStylesExtra";
import { WT_CSS } from "@/components/website-tree/websiteTreeStyles";
import {
  MARKETING_TREE_DIAL, MARKETING_TREE_LANDING, buildMarketingTreeBody, emptyMarketingTreeForm, validateMarketingTreeForm,
} from "@/lib/marketingTreeConfig";
import type { MarketingLanding, MarketingTreeForm, MarketingTreeVariant } from "@/lib/marketingTreeConfig";
import { isEstimadosPreview } from "@/lib/estimadosPreview";
import { trackMetaEvent } from "@/lib/metaPixel";
import { getMetaBrowserIds, setMetaAdvancedMatching } from "@/lib/metaMatching";
import { uuid } from "@/lib/uuid";

// Popup de /marketing-tree, el MISMO en las dos versiones del split test (y en /marketing-termite y /marketing-hvac, que le pasan su `landing`): formulario de 1 paso y, al
// guardar, la ventana para confirmar por WhatsApp. Aquí sale el evento Lead del pixel. `variant` (solo dentro del test) viaja al servidor para etiquetar el contacto y va como parámetro del Lead.

const IS_DEMO = isEstimadosPreview();
const SEND_ERROR = "No pudimos enviar tus datos. Intenta de nuevo.";

/** Respuesta de la Edge Function marketing-tree-request. */
interface FnJson { ok?: boolean; already?: boolean; error?: string }

async function callFn(fn: string, body: unknown): Promise<{ status: number; json: FnJson | null }> {
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${fn}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
    body: JSON.stringify(body),
  });
  let json: FnJson | null = null;
  try { json = await res.json() as FnJson; } catch { /* sin cuerpo */ }
  return { status: res.status, json };
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  variant?: MarketingTreeVariant;
  /** Función, pixel, ejemplo del negocio y mensaje de WhatsApp de la landing que lo abre (por defecto /marketing-tree). */
  landing?: MarketingLanding;
}

const MarketingTreeLeadDialog = ({ open, onOpenChange, variant, landing = MARKETING_TREE_LANDING }: Props) => {
  const pixelId = landing.pixelId;
  const [form, setForm] = useState<MarketingTreeForm>(emptyMarketingTreeForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [confirmedWa, setConfirmedWa] = useState(false);
  /** Lead una sola vez, y solo si el pedido es nuevo (un WhatsApp repetido no cuenta como lead nuevo). */
  const leadSent = useRef(false);
  const newLead = useRef(false);
  /** Mismo id para el Lead del pixel y el de la Conversions API (el servidor lo recibe en `tracking`): así Meta cuenta uno solo. */
  const leadEventId = useRef(uuid());
  /** Contact (solo en las landings con `contactEvent`): una vez por ventana, aunque la persona vuelva a tocar el botón. */
  const contactSent = useRef(false);

  useEffect(() => {
    if (!done || IS_DEMO || !pixelId || leadSent.current || !newLead.current) return;
    leadSent.current = true;
    try {
      // Coincidencia avanzada: los datos del formulario viajan (hasheados por el pixel) con el Lead.
      setMetaAdvancedMatching(pixelId, form);
      trackMetaEvent("Lead", landing.eventParams(variant), leadEventId.current, pixelId);
    } catch { /* no crítico */ }
  }, [done]);

  const confirmWhatsapp = () => {
    setConfirmedWa(true);
    if (!landing.contactEvent || IS_DEMO || !pixelId || contactSent.current) return;
    contactSent.current = true;
    try { trackMetaEvent("Contact", landing.eventParams(variant), uuid(), pixelId); } catch { /* no crítico */ }
  };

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
        const tracking = { event_id: leadEventId.current, ...getMetaBrowserIds(), url: window.location.href };
        const r = await callFn(landing.fn, { ...buildMarketingTreeBody(form), ...(variant ? { variant } : {}), tracking });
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

  // Antes de enviar: el formulario. Después: el diseño de la ventana de confirmación de /website-tree (con sus estilos, que solo se cargan ahí), con poco
  // texto; no se cierra hasta que la persona toque el botón de WhatsApp.
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && done && !confirmedWa) return; onOpenChange(o); }}>
      <DialogContent
        hideClose={done && !confirmedWa}
        className={`block gap-0 border-0 p-0 w-[calc(100%-24px)] max-h-[94dvh] overflow-y-auto rounded-2xl ${done ? "max-w-[480px] bg-[#F5F8F1]" : "max-w-[430px] bg-white"}`}
      >
        <DialogTitle className="sr-only">{done ? "Pedido recibido, falta confirmar" : "Déjanos tus datos"}</DialogTitle>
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
                  <h2>¡Recibido! Solo falta confirmar</h2>
                  <div className="ct-prog" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={90} aria-label="Avance de tu pedido: 90 %"><div className="ct-prog-track"><i /></div></div>
                  <p><b>Envíanos el mensaje por WhatsApp</b> para verificar tu número y coordinar tu mes gratis. Sin este paso, tu pedido queda pendiente.</p>
                  <a className="ct-wa" data-testid="confirmar-whatsapp" href={landing.whatsappUrl(form)} target="_blank" rel="noopener noreferrer" onClick={confirmWhatsapp}>
                    <WhatsAppIcon className="ct-wa-ic" />Confirmar mi mes gratis
                  </a>
                  {confirmedWa && <p className="wt-hint" style={{ marginTop: 12 }}>¿No se abrió? Vuelve a tocar el botón.</p>}
                  {confirmedWa && <button type="button" className="ct-done-close" onClick={() => onOpenChange(false)}>Cerrar</button>}
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="mt-form">
            <h2>Déjanos tus datos</h2>
            <form onSubmit={submit} noValidate>
              <label className="mt-field"><span>Nombre y Apellido</span>
                <input className="mt-in" value={form.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" placeholder="Ej: Carlos Ramírez" maxLength={120} /></label>
              <label className="mt-field"><span>Nombre del Negocio</span>
                <input className="mt-in" value={form.business} onChange={(e) => set("business", e.target.value)} autoComplete="organization" placeholder={landing.businessPlaceholder} maxLength={120} /></label>
              <label className="mt-field"><span>Ciudad, Estado y ZIP Code</span>
                <input className="mt-in" value={form.location} onChange={(e) => set("location", e.target.value)} autoComplete="address-level2" placeholder="Ej: Houston, TX 77002" maxLength={120} /></label>
              <div className="mt-field" role="group" aria-label="Número de WhatsApp">
                <span><WhatsAppIcon />Número de WhatsApp</span>
                <div className="mt-tel"><PhoneInput value={form.whatsapp} onChange={(v) => set("whatsapp", v)} defaultDial={MARKETING_TREE_DIAL} placeholder="713 555 0101" /></div>
              </div>
              {error && <div className="mt-err" role="alert">{error}</div>}
              <button type="submit" className="mt-send" disabled={busy}>
                {busy ? "Enviando…" : <><b>Pedir mi mes de marketing gratis</b><small>Para conseguir más clientes</small></>}
              </button>
              <p className="mt-legal">Al enviar, aceptas que te contactemos por WhatsApp.</p>
            </form>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default MarketingTreeLeadDialog;
