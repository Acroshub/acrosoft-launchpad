import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Ban, Bell, ChevronLeft, Loader2, Mail, MessageSquareText, Send, Workflow } from "lucide-react";
import { toast } from "sonner";
import WhatsAppIcon from "@/components/shared/WhatsAppIcon";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSendCommEmail, useSendCommSms } from "@/hooks/useComms";
import { accountBadges, CHANNEL_LABEL, personEmail, type CommChannel, type CommMessage, type CommPerson } from "@/lib/comms";

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export function ChannelIcon({ channel, size = 11 }: { channel: CommChannel; size?: number }) {
  if (channel === "email") return <Mail size={size} />;
  if (channel === "sms") return <MessageSquareText size={size} />;
  if (channel === "push") return <Bell size={size} />;
  return <WhatsAppIcon size={size} className="shrink-0" />;
}

/** SMS, correo, push o WhatsApp sin chat dentro del hilo. Se distingue de los WhatsApp del chat por el color y el canal. */
export function CommBubble({ msg }: { msg: CommMessage }) {
  const incoming = msg.direction === "in";
  const failed = msg.status === "failed";
  const time = new Date(msg.created_at).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
  return (
    <div id={`comm-${msg.id}`} className={`flex ${incoming ? "justify-start" : "justify-end"} mb-1.5 px-3`}>
      <div className={`max-w-[78%] sm:max-w-[65%] rounded-2xl text-sm shadow-sm border ${
        incoming ? "rounded-tl-sm bg-white dark:bg-zinc-800 border-border/40" : "rounded-tr-sm bg-zinc-800 dark:bg-zinc-700 text-white border-transparent"
      } ${failed ? "ring-1 ring-red-400" : ""}`}>
        <div className={`flex items-center gap-1.5 px-3.5 pt-2 text-[10px] font-semibold uppercase tracking-wide ${incoming ? "text-muted-foreground" : "text-white/70"}`}>
          <ChannelIcon channel={msg.channel} size={11} />
          {CHANNEL_LABEL[msg.channel]}
          {msg.source === "automation" && <span title="Lo envió una automatización" className="inline-flex"><Workflow size={10} /></span>}
        </div>
        {msg.subject && <p className="px-3.5 pt-1 font-semibold leading-snug break-words">{msg.subject}</p>}
        <p className="px-3.5 pt-1 pb-1 leading-relaxed whitespace-pre-wrap break-words">{msg.body}</p>
        {failed && (
          <p className="mx-3.5 mb-1 flex items-start gap-1 text-[11px] text-red-300 dark:text-red-300">
            <AlertTriangle size={11} className="mt-0.5 shrink-0" /> {msg.error || "No se pudo enviar"}
          </p>
        )}
        <p className={`px-3.5 pb-1.5 text-[10px] text-right ${incoming ? "text-muted-foreground" : "text-white/60"}`}>{time}</p>
      </div>
    </div>
  );
}

/**
 * De qué cuentas es la persona: una insignia por cuenta («Dueño · …» si es dueño de esa subcuenta).
 * Con `titled`, en dos grupos con título: «Dueño de» (cuentas suyas) y «Contacto en» (cuentas donde es un contacto).
 */
export function AccountBadges({ people, max = 3, titled = false }: { people: CommPerson[]; max?: number; titled?: boolean }) {
  const badges = useMemo(() => accountBadges(people), [people]);
  if (!badges.length) return null;
  if (titled) {
    const owner = badges.filter((b) => b.owner);
    const contact = badges.filter((b) => !b.owner);
    return (
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
        {owner.length > 0 && <BadgeGroup title="Dueño de" badges={owner} />}
        {contact.length > 0 && <BadgeGroup title="Contacto en" badges={contact} />}
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1 min-w-0 overflow-hidden">
      {badges.slice(0, max).map((b) => <AccountBadge key={b.account_id} badge={b} />)}
      {badges.length > max && (
        <span className="text-[10px] text-muted-foreground shrink-0" title={badges.slice(max).map((b) => b.label).join(", ")}>
          +{badges.length - max}
        </span>
      )}
    </span>
  );
}

type Badge = ReturnType<typeof accountBadges>[number];

function BadgeGroup({ title, badges }: { title: string; badges: Badge[] }) {
  return (
    <span className="flex items-center gap-1 min-w-0">
      <span className="text-[10px] text-muted-foreground shrink-0">{title}</span>
      {badges.map((b) => <AccountBadge key={b.account_id} badge={b} plain />)}
    </span>
  );
}

function AccountBadge({ badge: b, plain = false }: { badge: Badge; plain?: boolean }) {
  const name = b.label.replace(/^Dueño · /, "");
  return (
    <span
      title={b.owner ? `Dueño de ${name}` : `Contacto en ${name}`}
      className={`inline-flex items-center px-1.5 py-px rounded-md text-[10px] font-medium leading-[15px] truncate max-w-[150px] ${
        b.owner ? "bg-violet-500/12 text-violet-700 dark:text-violet-300"
          : b.is_main ? "bg-secondary text-muted-foreground" : "bg-[#1877F2]/10 text-[#1877F2]"
      }`}
    >
      {plain ? name : b.label}
    </span>
  );
}

export function SmsStopBadge({ since }: { since: string }) {
  return (
    <span
      title={`Respondió STOP el ${new Date(since).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}: ya no recibe SMS`}
      className="inline-flex items-center gap-1 px-1.5 py-px rounded-md text-[10px] font-semibold leading-[15px] bg-red-500/10 text-red-600 dark:text-red-400 shrink-0"
    >
      <Ban size={9} /> SMS STOP
    </span>
  );
}

export type ComposerChannel = "whatsapp" | "email" | "sms";

/** WhatsApp | Correo | SMS encima del cuadro de texto. Un canal con motivo queda apagado y el motivo sale al pasar el mouse. */
export function ChannelTabs({ value, onChange, whatsappDisabled, smsDisabled }: {
  value: ComposerChannel; onChange: (c: ComposerChannel) => void; whatsappDisabled?: string; smsDisabled?: string | null;
}) {
  const tabs: { id: ComposerChannel; label: string; disabled?: string | null }[] = [
    { id: "whatsapp", label: "WhatsApp", disabled: whatsappDisabled },
    { id: "email", label: "Correo" },
    { id: "sms", label: "SMS", disabled: smsDisabled },
  ];
  return (
    <div className="flex items-center gap-1 mb-2">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          disabled={!!t.disabled}
          title={t.disabled ?? undefined}
          onClick={() => onChange(t.id)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
            value === t.id ? "bg-foreground text-background" : "text-muted-foreground hover:bg-secondary hover:text-foreground"
          }`}
        >
          <ChannelIcon channel={t.id} size={12} /> {t.label}
        </button>
      ))}
    </div>
  );
}

/**
 * SMS a mano: sale por el toll-free de Acros Software LLC y queda en el hilo. El servidor pone el pie y, la primera
 * vez, «Reply STOP»; si no hay base para escribirle (no aceptó ni ha escrito antes) responde con el motivo.
 */
export function SmsComposer({ people, phoneKey, blockedReason }: {
  people: CommPerson[]; phoneKey: string | null; blockedReason?: string | null;
}) {
  const send = useSendCommSms();
  const [body, setBody] = useState("");
  const valid = !!phoneKey && !blockedReason && !!body.trim();

  const submit = async () => {
    if (!valid || send.isPending || !phoneKey) return;
    const contact = people.find((p) => p.kind === "contact");
    try {
      await send.mutateAsync({
        phone: phoneKey, body: body.trim(),
        account_id: contact?.account_id ?? null, contact_id: contact?.contact_id ?? null,
      });
      setBody("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo enviar el SMS");
    }
  };

  return (
    <div className="flex items-end gap-2">
      <Textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={blockedReason ?? "Mensaje SMS"}
        disabled={!!blockedReason}
        maxLength={1000}
        rows={2}
        className="flex-1 min-h-[52px] max-h-40 resize-none"
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }}
      />
      <button
        type="button"
        onClick={submit}
        disabled={!valid || send.isPending}
        title="Enviar SMS"
        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-white bg-[#1877F2] transition-all shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {send.isPending ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
      </button>
    </div>
  );
}

type EmailStep = "from" | "to" | "subject";

/**
 * Correo a mano: sale a nombre de la cuenta elegida y queda en el hilo. Las respuestas no vuelven al CRM.
 * En PC se ven De / Para / Asunto y el mensaje a la vez. En teléfono ocupaba media pantalla, así que va por pasos:
 * De (solo si la persona está en varias cuentas; con una sola ya queda elegida) → Para → Asunto → mensaje. Lo ya
 * elegido se resume en una línea con un botón «Atrás».
 */
export function EmailComposer({ people, phoneKey, fallbackEmail }: {
  people: CommPerson[]; phoneKey: string | null; fallbackEmail?: string | null;
}) {
  const isMobile = useIsMobile();
  const send = useSendCommEmail();
  const badges = useMemo(() => accountBadges(people), [people]);
  const [to, setTo] = useState(() => personEmail(people, fallbackEmail) ?? "");
  const [accountId, setAccountId] = useState<string>(badges[0]?.account_id ?? "");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  // Al cambiar de persona (o al llegar sus fichas), se proponen su correo y su cuenta.
  useEffect(() => { setTo(personEmail(people, fallbackEmail) ?? ""); }, [people, fallbackEmail]);
  useEffect(() => { if (!badges.some((b) => b.account_id === accountId)) setAccountId(badges[0]?.account_id ?? ""); }, [badges, accountId]);

  // Pasos del teléfono. `null` = todavía no se tocó nada (arranca en el primer paso).
  const steps = useMemo<EmailStep[]>(() => (badges.length > 1 ? ["from", "to", "subject"] : ["to", "subject"]), [badges.length]);
  const [stepState, setStepState] = useState<EmailStep | "body" | null>(null);
  const step: EmailStep | "body" = stepState && (stepState === "body" || steps.includes(stepState)) ? stepState : steps[0];
  const stepIndex = step === "body" ? steps.length : steps.indexOf(step);
  const threadId = phoneKey ?? fallbackEmail ?? "";
  useEffect(() => { setStepState(null); }, [threadId]);

  const toValid = EMAIL_RE.test(to.trim());
  const valid = toValid && subject.trim() && body.trim();
  const stepValid = step === "from" ? !!accountId : step === "to" ? toValid : step === "subject" ? !!subject.trim() : true;
  const advance = () => { if (stepValid && step !== "body") setStepState(steps[stepIndex + 1] ?? "body"); };
  const back = () => { if (stepIndex > 0) setStepState(steps[stepIndex - 1]); };

  const submit = async () => {
    if (!valid || send.isPending) return;
    const contact = people.find((p) => p.account_id === accountId && p.kind === "contact");
    try {
      await send.mutateAsync({
        to: to.trim(), subject: subject.trim(), body: body.trim(),
        account_id: accountId || null, contact_id: contact?.contact_id ?? null, phone: phoneKey,
      });
      setSubject(""); setBody("");
      setStepState("subject"); // el siguiente correo a la misma persona solo pide un asunto nuevo
      toast.success("Correo enviado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo enviar el correo");
    }
  };

  const fromName = badges.find((b) => b.account_id === accountId)?.label.replace(/^Dueño · /, "") ?? "Acros Software";
  const field = "h-9 flex-1 min-w-0 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0";
  const onEnter = (e: React.KeyboardEvent) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); advance(); } };

  const bodyRow = (
    <div className="flex items-end gap-2">
      <Textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Mensaje"
        rows={3}
        autoFocus={isMobile}
        className="flex-1 min-h-[72px] max-h-48 resize-none"
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); } }}
      />
      <button
        type="button"
        onClick={submit}
        disabled={!valid || send.isPending}
        title="Enviar correo"
        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-white bg-[#1877F2] transition-all shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {send.isPending ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
      </button>
    </div>
  );

  if (!isMobile) {
    return (
      <div className="space-y-2">
        <div className="rounded-lg border border-input divide-y divide-border">
          <ComposerRow label="De">
            {badges.length > 1 ? (
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="h-9 flex-1 min-w-0 bg-transparent text-base md:text-sm font-medium outline-none truncate"
              >
                {badges.map((b) => <option key={b.account_id} value={b.account_id}>{b.label.replace(/^Dueño · /, "")}</option>)}
              </select>
            ) : (
              <span className="h-9 flex items-center text-sm font-medium truncate">{fromName}</span>
            )}
          </ComposerRow>
          <ComposerRow label="Para">
            <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="correo@ejemplo.com" type="email" className={field} />
          </ComposerRow>
          <ComposerRow label="Asunto">
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} className={field} />
          </ComposerRow>
        </div>
        {bodyRow}
      </div>
    );
  }

  // Lo ya elegido, resumido. Con una sola cuenta «De» ya viene elegido y no es un paso.
  const summary: { label: string; value: string }[] = [];
  if (!steps.includes("from") || stepIndex > steps.indexOf("from")) summary.push({ label: "De", value: fromName });
  if (stepIndex > steps.indexOf("to")) summary.push({ label: "Para", value: to.trim() });
  if (stepIndex > steps.indexOf("subject")) summary.push({ label: "Asunto", value: subject.trim() });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1">
        {summary.map((c) => (
          <span key={c.label} className="inline-flex items-center gap-1 min-w-0 max-w-full rounded-full bg-secondary px-2.5 py-1 text-xs">
            <span className="text-muted-foreground shrink-0">{c.label}</span>
            <span className="font-medium truncate">{c.value}</span>
          </span>
        ))}
        {stepIndex > 0 && (
          <button
            type="button"
            onClick={back}
            className="ml-auto inline-flex items-center gap-0.5 rounded-full px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
          >
            <ChevronLeft size={14} /> Atrás
          </button>
        )}
      </div>

      {step === "body" ? bodyRow : (
        <div className="flex items-center gap-2 rounded-lg border border-input pl-3 pr-1 py-1">
          <span className="w-12 shrink-0 text-xs text-muted-foreground">{step === "from" ? "De" : step === "to" ? "Para" : "Asunto"}</span>
          {step === "from" && (
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              aria-label="De"
              className="h-9 flex-1 min-w-0 bg-transparent text-base font-medium outline-none truncate"
            >
              {badges.map((b) => <option key={b.account_id} value={b.account_id}>{b.label.replace(/^Dueño · /, "")}</option>)}
            </select>
          )}
          {step === "to" && (
            <Input
              value={to} onChange={(e) => setTo(e.target.value)} onKeyDown={onEnter}
              placeholder="correo@ejemplo.com" type="email" inputMode="email" autoCapitalize="none" aria-label="Para"
              autoFocus={stepState !== null} className={field}
            />
          )}
          {step === "subject" && (
            <Input
              value={subject} onChange={(e) => setSubject(e.target.value)} onKeyDown={onEnter}
              maxLength={200} aria-label="Asunto" autoFocus={stepState !== null} className={field}
            />
          )}
          <button
            type="button"
            onClick={advance}
            disabled={!stepValid}
            aria-label="Siguiente"
            title="Siguiente"
            className="w-9 h-9 flex items-center justify-center rounded-full text-white bg-[#1877F2] transition-all shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ArrowRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

function ComposerRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex items-center gap-3 px-3">
      <span className="w-12 shrink-0 text-xs text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
