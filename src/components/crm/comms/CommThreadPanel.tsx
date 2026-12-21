import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Loader2, Mail, MessageSquare } from "lucide-react";
import { useCommMessages } from "@/hooks/useComms";
import { formatWaIdentifier } from "@/lib/wa-recipient";
import { isEmailKey, personName, smsBlockReason, type CommPerson } from "@/lib/comms";
import { AccountBadges, ChannelTabs, CommBubble, EmailComposer, SmsComposer, SmsStopBadge, type ComposerChannel } from "./CommParts";
import { getAvatarColor, getDateLabel } from "./format";

const NO_WA_CHAT = "Esta persona no tiene chat de WhatsApp: para escribirle primero hace falta una plantilla aprobada (Automatizaciones).";

/**
 * Hilo de una persona que solo tiene SMS, correos o WhatsApp de automatizaciones (sin chat de WhatsApp).
 * Mismo aspecto que el chat; abajo se le puede escribir un correo o un SMS.
 */
export default function CommThreadPanel({ threadKey, people, optedOutAt, onBack }: {
  threadKey: string;
  people: CommPerson[];
  optedOutAt?: string | null;
  onBack?: () => void;
}) {
  const { data: messages = [], isLoading } = useCommMessages(threadKey, true);
  const [channel, setChannel] = useState<ComposerChannel>("email");
  const bottomRef = useRef<HTMLDivElement>(null);

  const emailOnly = isEmailKey(threadKey);
  const phoneKey = emailOnly ? null : threadKey;
  const smsBlocked = smsBlockReason(phoneKey, optedOutAt);
  const fallbackEmail = emailOnly ? threadKey.slice("email:".length) : [...messages].reverse().find((m) => m.email)?.email ?? null;
  const title = personName(people) ?? (emailOnly ? fallbackEmail ?? "" : formatWaIdentifier(threadKey));
  const subtitle = emailOnly ? (personName(people) ? fallbackEmail : null) : (personName(people) ? formatWaIdentifier(threadKey) : null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ block: "end" }); }, [messages.length, threadKey]);
  // Si a esta persona ya no se le puede escribir un SMS (otro hilo, o respondió STOP), se vuelve al correo.
  useEffect(() => { if (channel === "sms" && smsBlocked) setChannel("email"); }, [channel, smsBlocked]);

  return (
    <div className="flex flex-col h-full">
      <div className="px-3 sm:px-4 border-b flex items-center gap-2 shrink-0 bg-card" style={{ paddingTop: "max(0.625rem, env(safe-area-inset-top))", paddingBottom: "0.625rem" }}>
        {onBack && (
          <button onClick={onBack} className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-secondary transition-colors shrink-0 -ml-1">
            <ChevronLeft size={20} className="text-muted-foreground" />
          </button>
        )}
        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center shrink-0 text-white font-bold text-sm"
          style={{ backgroundColor: getAvatarColor(title || "?") }}>
          {emailOnly && !personName(people) ? <Mail size={16} /> : (title[0] ?? "?").toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold truncate leading-tight">{title}</p>
          <div className="flex items-center gap-1.5 min-w-0">
            {subtitle && <p className="text-[11px] text-muted-foreground truncate shrink-0">{subtitle}</p>}
            {optedOutAt && <SmsStopBadge since={optedOutAt} />}
          </div>
          <div className="mt-0.5"><AccountBadges people={people} titled /></div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto py-3 bg-[#F0F2F5] dark:bg-zinc-900/50" style={{ overscrollBehavior: "contain" }}>
        {isLoading ? (
          <div className="flex justify-center pt-10"><Loader2 size={20} className="animate-spin text-muted-foreground" /></div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-muted-foreground px-6">
            <MessageSquare size={22} className="opacity-30" />
            <p className="text-sm text-center">Sin mensajes.</p>
          </div>
        ) : (
          messages.map((msg, i) => {
            const prev = messages[i - 1];
            const showDate = !prev || getDateLabel(msg.created_at) !== getDateLabel(prev.created_at);
            return (
              <div key={msg.id}>
                {showDate && (
                  <div className="flex justify-center my-3 px-4">
                    <span className="text-[11px] text-muted-foreground bg-white dark:bg-zinc-800 border border-border/40 px-3 py-1 rounded-full shadow-sm font-medium capitalize">
                      {getDateLabel(msg.created_at)}
                    </span>
                  </div>
                )}
                <CommBubble msg={msg} />
              </div>
            );
          })
        )}
        <div ref={bottomRef} className="h-2" />
      </div>

      <div className="px-3 pt-2 border-t bg-card shrink-0" style={{ paddingBottom: "max(1.75rem, env(safe-area-inset-bottom))" }}>
        <ChannelTabs value={channel} onChange={setChannel} whatsappDisabled={NO_WA_CHAT} smsDisabled={smsBlocked} />
        {channel === "sms"
          ? <SmsComposer people={people} phoneKey={phoneKey} blockedReason={smsBlocked} />
          : <EmailComposer people={people} phoneKey={phoneKey} fallbackEmail={fallbackEmail} />}
      </div>
    </div>
  );
}
