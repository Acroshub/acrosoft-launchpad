import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Ban, Check, ChevronRight, CircleDollarSign, Lock, Loader2, ShieldCheck, Timer, type LucideIcon } from "lucide-react";
import AcrosoftLogo from "@/components/shared/AcrosoftLogo";
import PhoneInput from "@/components/shared/PhoneInput";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { addNoindex } from "@/lib/noindex";
import { cn } from "@/lib/utils";
import {
  BRAND_LABEL, CARD_FN, CARD_RETENTION_DAYS, EMPTY_CARD_FORM, buildCardBody, cvvLength, detectBrand, formatCardNumber, formatExpiry,
  maxNumberLength, onlyDigits, validateCardForm, type CardFormField, type CardFormValues,
} from "@/lib/cardForm";

// /tarjeta — quien ya llenó el onboarding deja aquí la tarjeta que quiere usar para pagar sus anuncios en Facebook o Google, en vez de mandar
// una foto o dictarla por teléfono. NO es una compra ni un pago a Acros Software (el primer mes de servicio sigue siendo $0): no se cobra nada.
// Solo se piden los datos de la tarjeta. De quién es se sabe por el contacto del onboarding: al enviarlo, /onboarding-acros lleva aquí con
// `?s=<id del envío>`. Sin ese id (link suelto o vencido) se pide además el WhatsApp para encontrar al contacto.
// Tres pantallas, y el formulario solo aparece al final y si la persona lo decide:
//   1. «¿Cómo pagarás tus anuncios?» (solo desde el onboarding): «Yo pagaré con mi tarjeta» sigue; «Prefiero depositar a Acros Software» no pide
//      tarjeta y pasa a la pantalla final del onboarding.
//   2. Decisión: garantías, resumen «Total hoy $0» y dos botones: «Sí, quiero guardar la tarjeta ahora» (recomendado) u «Omitir». Omitir no
//      sale directo: abre un aviso («¿Seguro?») que da otra oportunidad de guardarla.
//   3. El formulario.
// Desde el onboarding se termina guardando, omitiendo o eligiendo depositar: en los tres casos se pasa a la pantalla final del onboarding
// (/onboarding-acros?listo=1, la de «¡Información recibida!»). Omitir y depositar no mandan ni guardan nada.
// Con un link suelto (sin onboarding) se empieza en la pantalla 2, sin «Omitir».
// Los datos viajan por HTTPS a la Edge Function card-submit, que los cifra (AES-256-GCM) y los guarda en la cuenta del superadmin
// (CRM › Tarjetas). Nada de la tarjeta se guarda en el navegador (ni localStorage ni cookies) ni se manda a ninguna herramienta de seguimiento.
const PAGE_TITLE = "Método de pago para tus anuncios | Acros Software";
const SEND_ERROR = "No pudimos guardar tus datos. Revisa tu conexión e inténtalo de nuevo.";
const ONBOARDING_DONE_URL = "/onboarding-acros?listo=1";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Paleta de marca (teal) solo en esta página.
const BRAND_VARS = {
  "--primary": "175 77% 26%",
  "--primary-foreground": "0 0% 100%",
  "--ring": "175 77% 26%",
} as React.CSSProperties;

// ─── Logos (los de marca, con su color) ───────────────────────────────────────

const FacebookMark = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
    <path fill="#0866FF" d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z" />
  </svg>
);

const GoogleMark = () => (
  <svg viewBox="0 0 48 48" className="h-5 w-5 shrink-0" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

/** Logo con su nombre, como firma de confianza: texto plano, sin borde, fondo ni sombra (no debe parecer un botón). */
const PlatformLogo = ({ children, name }: { children: React.ReactNode; name: string }) => (
  <span className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
    {children}{name}
  </span>
);

/** Una de las garantías de arriba. */
const Assurance = ({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) => (
  <li className="flex gap-3">
    <span aria-hidden className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-teal-700 shadow-sm ring-1 ring-teal-700/15">
      <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
    </span>
    <div className="min-w-0">
      <p className="text-sm font-semibold text-foreground">{title}</p>
      <p className="mt-0.5 text-sm leading-snug text-muted-foreground">{children}</p>
    </div>
  </li>
);

/** Franja de confianza (como la de un checkout): iconos pequeños en una sola fila. Solo dice cosas que son ciertas; no son certificaciones de terceros. */
const TrustItem = ({ icon: Icon, title, sub }: { icon: LucideIcon; title: string; sub: string }) => (
  <li className="flex flex-col items-center gap-1 px-1 py-3 text-center">
    <Icon aria-hidden className="h-4 w-4 text-teal-700" strokeWidth={2} />
    <p className="text-[10px] font-semibold leading-tight text-foreground">{title}</p>
    <p className="text-[10px] leading-tight text-muted-foreground">{sub}</p>
  </li>
);

/** Una de las dos opciones de «¿cómo pagarás tus anuncios?». */
const Choice = ({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) => (
  <button type="button" onClick={onClick}
    className="group flex w-full items-center gap-4 rounded-2xl border-2 bg-white p-5 text-left shadow-sm transition hover:border-teal-700 hover:shadow-md active:scale-[0.99]">
    <span className="min-w-0 flex-1">
      <span className="block text-base font-bold text-foreground">{title}</span>
      <span className="mt-1 block text-sm leading-snug text-muted-foreground">{children}</span>
    </span>
    <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-muted-foreground transition group-hover:text-teal-700" />
  </button>
);

const BackButton = ({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) => (
  <button type="button" onClick={onClick} disabled={disabled}
    className="-ml-1 inline-flex items-center gap-1 rounded-lg px-1 py-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50">
    <ArrowLeft className="h-4 w-4" strokeWidth={2.25} /> Volver
  </button>
);

/** Sellos de seguridad y nota de borrado (se ven en los dos pasos). */
const Seals = () => (
  <section aria-label="Sellos de seguridad" className="space-y-4">
    <ul className="grid grid-cols-4 divide-x overflow-hidden rounded-xl border bg-white">
      <TrustItem icon={Lock} title="Conexión cifrada" sub="SSL / TLS" />
      <TrustItem icon={ShieldCheck} title="Datos protegidos" sub="Cifrado AES-256" />
      <TrustItem icon={Ban} title="Sin cargos" sub="No es una compra" />
      <TrustItem icon={Timer} title="Borrado automático" sub={`${CARD_RETENTION_DAYS} días`} />
    </ul>
    <p className="mx-auto max-w-md text-center text-xs leading-relaxed text-muted-foreground">
      Cuando agregamos tu tarjeta a tu cuenta publicitaria, la eliminamos de nuestro sistema. Si por algo no se hace, se borra sola a los {CARD_RETENTION_DAYS} días.
    </p>
  </section>
);

/** Tarjeta que se va dibujando mientras se escribe (solo en pantalla: nada sale de aquí). */
const CardPreview = ({ v }: { v: CardFormValues }) => {
  const digits = onlyDigits(v.number);
  const brand = detectBrand(digits);
  const shown = formatCardNumber(v.number) || "";
  const mask = brand === "amex" ? "•••• •••••• •••••" : "•••• •••• •••• ••••";
  const display = shown + mask.slice(shown.length);
  return (
    <div aria-hidden className="relative mx-auto aspect-[1.586/1] w-full max-w-[19rem] select-none overflow-hidden rounded-2xl bg-gradient-to-br from-[#0F766E] to-[#14161F] p-5 text-white shadow-lg">
      <div className="absolute -right-10 -top-12 h-40 w-40 rounded-full bg-white/10" />
      <div className="absolute -bottom-16 -left-8 h-44 w-44 rounded-full bg-white/5" />
      <div className="relative flex h-full flex-col justify-between">
        <div className="flex items-start justify-between">
          <div className="h-7 w-10 rounded-md bg-gradient-to-br from-amber-200 to-amber-400/80" />
          <span className="text-sm font-bold italic tracking-wide">{BRAND_LABEL[brand] || ""}</span>
        </div>
        <p className="font-mono text-[1.15rem] tracking-[0.12em] tabular-nums">{display}</p>
        <div className="flex items-end justify-between gap-3 text-[11px] uppercase tracking-wide">
          <span className="min-w-0 truncate">{v.holder.trim() || "Nombre en la tarjeta"}</span>
          <span className="font-mono tabular-nums">{v.expiry || "MM/AA"}</span>
        </div>
      </div>
    </div>
  );
};

const Field = ({ label, error, children, className }: { label: string; error?: string; children: React.ReactNode; className?: string }) => (
  <label className={cn("block space-y-1.5", className)}>
    <span className="text-sm font-medium text-foreground">{label}</span>
    {children}
    {error && <span role="alert" className="block text-xs font-medium text-destructive">{error}</span>}
  </label>
);

const inputCls = "h-11 rounded-xl";
/** Etiqueta corta de la marca dentro del campo del número (el nombre completo no cabe en el celular). */
const SHORT_BRAND: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", amex: "Amex", discover: "Discover", other: "" };

const Tarjeta = () => {
  const navigate = useNavigate();
  // Viene del onboarding si trae el id de su envío (?s=…). Si no, o si el servidor lo rechaza, se pide el WhatsApp.
  const [submissionId] = useState(() => {
    const s = new URLSearchParams(window.location.search).get("s") ?? "";
    return UUID_RE.test(s) ? s : "";
  });
  const [needsPhone, setNeedsPhone] = useState(false);
  const askPhone = !submissionId || needsPhone;

  const [form, setForm] = useState<CardFormValues>(EMPTY_CARD_FORM);
  const [touched, setTouched] = useState<Partial<Record<CardFormField, boolean>>>({});
  const [trap, setTrap] = useState(""); // trampa para bots: una persona nunca lo ve ni lo llena
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  // «who»: ¿cómo pagarás tus anuncios? (solo desde el onboarding). «intro»: decisión, sin formulario. «form»: el formulario, solo si la persona dice que sí.
  const [step, setStep] = useState<"who" | "intro" | "form">(() => (submissionId ? "who" : "intro"));
  const [confirmSkip, setConfirmSkip] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const saveNow = useRef<HTMLButtonElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    window.scrollTo?.(0, 0);
    heading.current?.focus({ preventScroll: true }); // quien usa lector de pantalla oye el nuevo título
  }, [step]);

  useEffect(() => {
    document.title = PAGE_TITLE;
    window.scrollTo?.(0, 0); // se llega desde el final del onboarding: se abre arriba
    const robots = addNoindex();
    // Que ningún sitio reciba esta dirección como «referente» si la persona sale por un enlace.
    const ref = document.createElement("meta");
    ref.name = "referrer";
    ref.content = "no-referrer";
    document.head.appendChild(ref);
    return () => { robots(); ref.remove(); };
  }, []);

  const brand = detectBrand(onlyDigits(form.number));
  const errors = validateCardForm(form, { askPhone });
  const set = <K extends CardFormField>(k: K, value: CardFormValues[K]) => setForm((f) => ({ ...f, [k]: value }));
  const blur = (k: CardFormField) => setTouched((t) => ({ ...t, [k]: true }));
  const err = (k: CardFormField) => (touched[k] ? errors[k] : undefined);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (Object.keys(errors).length > 0) {
      setTouched(Object.fromEntries(Object.keys(EMPTY_CARD_FORM).map((k) => [k, true])));
      document.querySelector<HTMLElement>('[role="alert"]')?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${CARD_FN}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
        body: JSON.stringify({ ...buildCardBody(form, { submissionId, askPhone }), hp: trap }),
      });
      let json: { ok?: boolean; error?: string; code?: string } | null = null;
      try { json = await res.json(); } catch { /* sin cuerpo */ }
      if (res.status === 429) throw new Error("Demasiados intentos. Prueba de nuevo en un rato.");
      if (json?.code === "needs_phone") {
        // El link venció o no trae el onboarding: se pide el WhatsApp y se reintenta (los datos de la tarjeta se quedan escritos).
        setNeedsPhone(true);
        throw new Error(json.error ?? "Escribe tu número de WhatsApp.");
      }
      if (!res.ok || !json?.ok) throw new Error(json?.error ?? SEND_ERROR);
      setForm(EMPTY_CARD_FORM); // la tarjeta no se queda en pantalla ni en memoria
      // Desde el onboarding, lo que sigue es su pantalla final; con un link suelto, la confirmación de esta página.
      if (submissionId) navigate(ONBOARDING_DONE_URL);
      else { setDone(true); window.scrollTo({ top: 0 }); }
    } catch (err) {
      // Un fallo de red llega como TypeError en inglés («Failed to fetch»): se muestra el mensaje en español.
      setError(err instanceof Error && !(err instanceof TypeError) && err.message ? err.message : SEND_ERROR);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-teal-50/60 to-white" style={BRAND_VARS}>
      <header className="border-b border-border/60 bg-white">
        <div className="container mx-auto px-4">
          <div className="mx-auto flex h-16 max-w-xl items-center justify-between">
            <a href="/" aria-label="Acros Software"><AcrosoftLogo size="md" /></a>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 ring-1 ring-teal-700/15">
              <Lock className="h-3.5 w-3.5" strokeWidth={2.25} /> Conexión segura
            </span>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 sm:py-12">
        <div className="mx-auto max-w-xl space-y-7">
          {done ? (
            <section className="rounded-3xl border bg-white px-6 py-12 text-center shadow-sm" aria-live="polite">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-teal-700 text-white">
                <Check className="h-8 w-8" strokeWidth={2.5} />
              </div>
              <h1 className="mt-6 text-2xl font-black tracking-tight text-foreground">¡Listo, guardamos tu tarjeta!</h1>
              <p className="mx-auto mt-3 max-w-sm text-base leading-relaxed text-muted-foreground">
                Nosotros nos encargamos de agregarla a tu cuenta publicitaria. <strong className="font-semibold text-foreground">No se hizo ningún cargo.</strong>
              </p>
              <p className="mt-6 text-xs text-muted-foreground">Ya puedes cerrar esta página.</p>
            </section>
          ) : step === "who" ? (
            <>
              <div className="space-y-4">
                <p className="inline-flex items-center gap-1.5 rounded-full bg-teal-700/10 px-3 py-1 text-xs font-semibold text-teal-800">
                  <Check className="h-3.5 w-3.5" strokeWidth={3} /> Tu onboarding ya se envió · último paso
                </p>
                <h1 ref={heading} tabIndex={-1} className="text-balance text-3xl font-black tracking-tight text-foreground outline-none sm:text-4xl">
                  ¿Cómo pagarás tus anuncios en Facebook o Google?
                </h1>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2" aria-label="Facebook o Google">
                  <PlatformLogo name="Facebook"><FacebookMark /></PlatformLogo>
                  <PlatformLogo name="Google"><GoogleMark /></PlatformLogo>
                </div>
                <p className="text-base leading-relaxed text-muted-foreground">
                  Para que tus anuncios salgan, hay que pagarlos a Facebook o Google. Elige cómo prefieres hacerlo.
                </p>
              </div>

              <div className="space-y-3">
                <Choice title="Yo pagaré los anuncios con mi tarjeta" onClick={() => setStep("intro")}>
                  La guardas aquí, de forma segura, y nosotros la agregamos a tu cuenta publicitaria.
                </Choice>
                <Choice title="Prefiero depositar a Acros Software" onClick={() => navigate(ONBOARDING_DONE_URL)}>
                  Tú nos depositas el dinero de los anuncios y nosotros los pagamos con nuestra tarjeta.
                </Choice>
              </div>
            </>
          ) : step === "intro" ? (
            <>
              {submissionId && <div><BackButton onClick={() => setStep("who")} /></div>}
              <div className="space-y-4">
                {submissionId && (
                  <p className="inline-flex items-center gap-1.5 rounded-full bg-teal-700/10 px-3 py-1 text-xs font-semibold text-teal-800">
                    <Check className="h-3.5 w-3.5" strokeWidth={3} /> Tu onboarding ya se envió · último paso
                  </p>
                )}
                <h1 ref={heading} tabIndex={-1} className="text-balance text-3xl font-black tracking-tight text-foreground outline-none sm:text-4xl">
                  Guarda tu tarjeta para pagar tus anuncios en Facebook o Google
                </h1>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2" aria-label="Facebook o Google">
                  <PlatformLogo name="Facebook"><FacebookMark /></PlatformLogo>
                  <PlatformLogo name="Google"><GoogleMark /></PlatformLogo>
                </div>
                <p className="text-base leading-relaxed text-muted-foreground">
                  Es más rápido y más seguro que mandarnos una foto de tu tarjeta o dictarla por teléfono.
                </p>
              </div>

              <ul className="space-y-4 rounded-2xl border border-teal-700/20 bg-teal-50/70 p-5" aria-label="Seguridad y uso de tu tarjeta">
                <Assurance icon={ShieldCheck} title="Tus datos están protegidos">
                  Se envían cifrados y se guardan de forma segura.
                </Assurance>
                <Assurance icon={Ban} title="Esto no es una compra">
                  No se hace ningún cargo ni se debita dinero en este momento. Tu primer mes de servicio sigue siendo $0.
                </Assurance>
                <Assurance icon={CircleDollarSign} title="¿Para qué se usa?">
                  Será el método de pago de tus anuncios. Cuando se paguen, el dinero va directo a Facebook o Google, no a Acros Software.
                </Assurance>
              </ul>

              {/* Como el resumen de un pedido: el total de hoy es $0, para que se vea que guardar la tarjeta no cobra nada */}
              <section aria-label="Resumen" className="overflow-hidden rounded-2xl border-2 border-teal-700/25 bg-white shadow-sm">
                <div className="flex items-start justify-between gap-4 px-5 py-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">Servicio de Acros Software</p>
                    <p className="text-sm text-muted-foreground">Primer mes</p>
                  </div>
                  <p className="text-sm font-semibold tabular-nums text-foreground">$0</p>
                </div>
                <div className="flex items-center justify-between gap-4 border-t border-teal-700/15 bg-teal-50/70 px-5 py-4">
                  <p className="text-base font-bold text-foreground">Total a pagar hoy</p>
                  <p className="text-4xl font-black tabular-nums text-teal-700">$0</p>
                </div>
                <p className="border-t border-teal-700/15 px-5 py-3 text-xs leading-relaxed text-muted-foreground">
                  Para pagar tus anuncios, Facebook y Google necesitan una tarjeta guardada.
                </p>
              </section>

              <div className="space-y-3">
                <div className="relative rounded-2xl border-2 border-teal-700 bg-white p-3 pt-5 shadow-sm">
                  <span className="absolute -top-3 left-4 rounded-full bg-teal-700 px-3 py-0.5 text-xs font-bold text-white">Recomendado</span>
                  <button type="button" onClick={() => setStep("form")}
                    className="flex h-14 w-full items-center justify-center rounded-xl bg-teal-700 px-4 text-base font-bold text-white shadow-md transition hover:bg-teal-800 active:scale-[0.99]">
                    Sí, quiero guardar la tarjeta ahora
                  </button>
                  <p className="mt-2.5 text-center text-xs leading-relaxed text-muted-foreground">
                    Así evitas mandar fotos, dictarla por teléfono o coordinar reuniones después.
                  </p>
                </div>
                {/* Quien no quiera dejar la tarjeta no pierde nada: el onboarding ya se envió */}
                {submissionId && (
                  <button type="button" onClick={() => setConfirmSkip(true)}
                    className="flex h-12 w-full items-center justify-center rounded-xl border bg-white text-sm font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
                    Omitir
                  </button>
                )}
              </div>

              <Seals />

              {/* Omitir no es un clic sin más: se avisa qué implica y se da otra oportunidad de guardar la tarjeta (Esc o tocar fuera = quedarse aquí) */}
              <AlertDialog open={confirmSkip} onOpenChange={setConfirmSkip}>
                <AlertDialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl" onOpenAutoFocus={(e) => { e.preventDefault(); saveNow.current?.focus(); }}>
                  <AlertDialogHeader>
                    <AlertDialogTitle className="text-xl font-black">¿Seguro que quieres omitir?</AlertDialogTitle>
                    <AlertDialogDescription className="text-base leading-relaxed">
                      Si no guardas la tarjeta ahora, aceptas que la agregarás por tu cuenta en Facebook o Google, o que tendrás que reunirte con Daniel si
                      necesitas ayuda para configurar el método de pago.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter className="gap-2 sm:space-x-0">
                    <AlertDialogCancel onClick={() => navigate(ONBOARDING_DONE_URL)} className="h-12 rounded-xl text-muted-foreground">
                      Omitir de todos modos
                    </AlertDialogCancel>
                    <AlertDialogAction ref={saveNow} onClick={() => setStep("form")}
                      className="h-12 rounded-xl bg-teal-700 font-bold text-white hover:bg-teal-800">
                      Sí, guardar mi tarjeta ahora
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </>
          ) : (
            <>
              <div className="space-y-3">
                <BackButton onClick={() => setStep("intro")} disabled={busy} />
                <h1 ref={heading} tabIndex={-1} className="text-balance text-3xl font-black tracking-tight text-foreground outline-none sm:text-4xl">
                  Datos de tu tarjeta
                </h1>
                <p className="text-base text-muted-foreground">
                  Total a pagar hoy: <strong className="font-bold text-teal-700">$0</strong>
                </p>
              </div>

              <form onSubmit={submit} noValidate className="space-y-5 rounded-3xl border bg-white p-5 shadow-sm sm:p-7" autoComplete="on">
                {/* Trampa para bots (oculta a las personas y a los lectores de pantalla) */}
                <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                  <input type="text" name="hp_field" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
                </div>

                <CardPreview v={form} />

                <Field label="Nombre en la tarjeta" error={err("holder")}>
                  <Input className={cn(inputCls, "uppercase placeholder:normal-case")} name="ccname" autoComplete="cc-name" autoCapitalize="characters"
                    spellCheck={false} autoCorrect="off" value={form.holder} maxLength={80}
                    onChange={(e) => set("holder", e.target.value)} onBlur={() => blur("holder")} />
                </Field>

                <Field label="Número de la tarjeta" error={err("number")}>
                  <div className="relative">
                    <Input className={cn(inputCls, "pr-24 font-mono text-[15px] tracking-wide tabular-nums")} name="cardnumber" autoComplete="cc-number" inputMode="numeric"
                      spellCheck={false} autoCorrect="off" placeholder="1234 5678 9012 3456" value={form.number}
                      maxLength={maxNumberLength(brand) + 5}
                      onChange={(e) => set("number", formatCardNumber(e.target.value))} onBlur={() => blur("number")} />
                    <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-teal-800">
                      {SHORT_BRAND[brand] || <Lock className="h-4 w-4 text-muted-foreground" />}
                    </span>
                  </div>
                </Field>

                <div className="grid grid-cols-2 gap-3">
                  <Field label="Vencimiento" error={err("expiry")}>
                    <Input className={cn(inputCls, "font-mono tabular-nums")} name="exp" autoComplete="cc-exp" inputMode="numeric" placeholder="MM/AA"
                      spellCheck={false} value={form.expiry} maxLength={5}
                      onChange={(e) => set("expiry", formatExpiry(e.target.value))} onBlur={() => blur("expiry")} />
                  </Field>
                  <Field label="CVV" error={err("cvv")}>
                    <Input className={cn(inputCls, "font-mono tabular-nums")} name="cvc" autoComplete="cc-csc" inputMode="numeric"
                      placeholder={"•".repeat(cvvLength(brand))} spellCheck={false} value={form.cvv} maxLength={cvvLength(brand)}
                      onChange={(e) => set("cvv", onlyDigits(e.target.value).slice(0, cvvLength(brand)))} onBlur={() => blur("cvv")} />
                  </Field>
                </div>

                <Field label="Código postal (ZIP) de la tarjeta" error={err("zip")}>
                  <Input className={inputCls} name="postal" autoComplete="postal-code" spellCheck={false} value={form.zip} maxLength={12}
                    onChange={(e) => set("zip", e.target.value)} onBlur={() => blur("zip")} />
                </Field>

                {/* Solo si no viene del onboarding: sin esto no sabemos de quién es la tarjeta */}
                {askPhone && (
                  <div className="space-y-1.5 rounded-xl bg-secondary/50 p-3.5" onBlur={() => blur("phone")}>
                    <span className="text-sm font-medium text-foreground">Tu WhatsApp (para saber de quién es la tarjeta)</span>
                    <PhoneInput value={form.phone} onChange={(v) => set("phone", v)} defaultDial="+1" />
                    {err("phone") && <span role="alert" className="block text-xs font-medium text-destructive">{err("phone")}</span>}
                  </div>
                )}

                {error && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">{error}</p>}

                <div className="space-y-2.5">
                  <button type="submit" disabled={busy}
                    className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-teal-700 text-base font-bold text-white shadow-md transition hover:bg-teal-800 active:scale-[0.99] disabled:opacity-70">
                    {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Lock className="h-5 w-5" strokeWidth={2.25} />}
                    {busy ? "Guardando…" : "Guardar de forma segura"}
                  </button>
                  <p className="text-center text-xs leading-relaxed text-muted-foreground">
                    No se hará ningún cargo ahora. Al guardarla, autorizas a Acros Software a usar esta tarjeta como método de pago de tus anuncios.
                  </p>
                </div>
              </form>

              <Seals />
            </>
          )}

          <footer className="pb-4 text-center text-xs text-muted-foreground">
            © {new Date().getFullYear()} Acros Software · <a href="/privacy" className="underline underline-offset-2 hover:text-foreground">Privacidad</a>
          </footer>
        </div>
      </main>
    </div>
  );
};

export default Tarjeta;
