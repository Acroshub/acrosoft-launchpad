import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Ban, Bell, Loader2, Mail, MessageSquareText, Send, Workflow } from "lucide-react";
import { toast } from "sonner";
import WhatsAppIcon from "@/components/shared/WhatsAppIcon";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSendCommEmail } from "@/hooks/useComms";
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

/** De qué cuenta es la persona: una insignia por cuenta («Dueño · …» si es dueño de esa subcuenta). */
export function AccountBadges({ people, max = 3 }: { people: CommPerson[]; max?: number }) {
  const badges = useMemo(() => accountBadges(people), [people]);
  if (!badges.length) return null;
  return (
    <span className="flex items-center gap-1 min-w-0 overflow-hidden">
      {badges.slice(0, max).map((b) => (
        <span
          key={b.account_id}
          title={b.label}
          className={`inline-flex items-center px-1.5 py-px rounded-md text-[10px] font-medium leading-[15px] truncate max-w-[150px] ${
            b.owner ? "bg-violet-500/12 text-violet-700 dark:text-violet-300"
              : b.is_main ? "bg-secondary text-muted-foreground" : "bg-[#1877F2]/10 text-[#1877F2]"
          }`}
        >
          {b.label}
        </span>
      ))}
      {badges.length > max && (
        <span className="text-[10px] text-muted-foreground shrink-0" title={badges.slice(max).map((b) => b.label).join(", ")}>
          +{badges.length - max}
        </span>
      )}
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

const SMS_LOCKED = "El número de SMS solo está aprobado para confirmaciones y recordatorios de citas: los SMS salen desde Automatizaciones.";

/** WhatsApp | Correo | SMS encima del cuadro de texto. */
export function ChannelTabs({ value, onChange, whatsappDisabled }: {
  value: ComposerChannel; onChange: (c: ComposerChannel) => void; whatsappDisabled?: string;
}) {
  const tabs: { id: ComposerChannel; label: string; disabled?: string }[] = [
    { id: "whatsapp", label: "WhatsApp", disabled: whatsappDisabled },
    { id: "email", label: "Correo" },
    { id: "sms", label: "SMS", disabled: SMS_LOCKED },
  ];
  return (
    <div className="flex items-center gap-1 mb-2">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          disabled={!!t.disabled}
          title={t.disabled}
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

/** Correo a mano: sale a nombre de la cuenta elegida y queda en el hilo. Las respuestas no vuelven al CRM. */
export function EmailComposer({ people, phoneKey, fallbackEmail }: {
  people: CommPerson[]; phoneKey: string | null; fallbackEmail?: string | null;
}) {
  const send = useSendCommEmail();
  const badges = useMemo(() => accountBadges(people), [people]);
  const [to, setTo] = useState(() => personEmail(people, fallbackEmail) ?? "");
  const [accountId, setAccountId] = useState<string>(badges[0]?.account_id ?? "");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  // Al cambiar de persona (o al llegar sus fichas), se proponen su correo y su cuenta.
  useEffect(() => { setTo(personEmail(people, fallbackEmail) ?? ""); }, [people, fallbackEmail]);
  useEffect(() => { if (!badges.some((b) => b.account_id === accountId)) setAccountId(badges[0]?.account_id ?? ""); }, [badges, accountId]);

  const valid = EMAIL_RE.test(to.trim()) && subject.trim() && body.trim();
  const submit = async () => {
    if (!valid || send.isPending) return;
    const contact = people.find((p) => p.account_id === accountId && p.kind === "contact");
    try {
      await send.mutateAsync({
        to: to.trim(), subject: subject.trim(), body: body.trim(),
        account_id: accountId || null, contact_id: contact?.contact_id ?? null, phone: phoneKey,
      });
      setSubject(""); setBody("");
      toast.success("Correo enviado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo enviar el correo");
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="Para" type="email" className="h-9 flex-1 min-w-0" />
        {badges.length > 1 && (
          <select
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            title="Sale a nombre de esta cuenta"
            className="h-9 max-w-[45%] rounded-md border border-input bg-background px-2 text-base md:text-sm truncate"
          >
            {badges.map((b) => <option key={b.account_id} value={b.account_id}>{b.label.replace(/^Dueño · /, "")}</option>)}
          </select>
        )}
      </div>
      <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Asunto" maxLength={200} className="h-9" />
      <div className="flex items-end gap-2">
        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Mensaje"
          rows={3}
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
    </div>
  );
}
