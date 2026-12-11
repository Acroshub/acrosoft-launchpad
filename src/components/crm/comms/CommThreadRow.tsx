import { Mail } from "lucide-react";
import { formatWaIdentifier } from "@/lib/wa-recipient";
import { commPreview, commThreadTitle, isEmailKey, personName, type CommPerson, type CommThreadExtra } from "@/lib/comms";
import { AccountBadges, ChannelIcon, SmsStopBadge } from "./CommParts";
import { formatTime, getAvatarColor } from "./format";

/** Fila de la lista para una persona sin chat de WhatsApp (solo SMS, correos o WhatsApp de automatizaciones). */
export default function CommThreadRow({ thread, people, optedOutAt, selected, onSelect }: {
  thread: CommThreadExtra;
  people: CommPerson[];
  optedOutAt?: string | null;
  selected: boolean;
  onSelect: () => void;
}) {
  const title = commThreadTitle(thread, people);
  const emailOnly = isEmailKey(thread.key);
  const subtitle = personName(people) ? (emailOnly ? thread.email : formatWaIdentifier(thread.key)) : "";
  return (
    <button
      onClick={onSelect}
      className={`w-full text-left px-4 py-3 border-b transition-colors cursor-pointer ${
        selected ? "bg-[#1877F2]/8 dark:bg-[#1877F2]/10 border-l-2 border-l-[#1877F2]" : "hover:bg-secondary/60"
      }`}
    >
      <div className="flex items-center gap-3 min-h-[52px]">
        <div className="relative shrink-0">
          <div className="w-11 h-11 rounded-full flex items-center justify-center text-white font-semibold text-base"
            style={{ backgroundColor: getAvatarColor(title || "?") }}>
            {emailOnly && !personName(people) ? <Mail size={18} /> : (title[0] ?? "?").toUpperCase()}
          </div>
          <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full border-2 border-background bg-zinc-700 text-white flex items-center justify-center">
            <ChannelIcon channel={thread.last_channel} size={8} />
          </span>
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-foreground truncate">{title}</p>
            <span className="text-[11px] shrink-0 text-muted-foreground">{formatTime(thread.last_at)}</span>
          </div>
          {(subtitle || people.length > 0 || optedOutAt) && (
            <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
              {subtitle && <p className="text-[11px] truncate text-muted-foreground/70 shrink-0 max-w-[50%]">{subtitle}</p>}
              {optedOutAt && <SmsStopBadge since={optedOutAt} />}
              <AccountBadges people={people} max={1} />
            </div>
          )}
          <p className="text-[12px] truncate mt-0.5 text-muted-foreground">{commPreview(thread)}</p>
        </div>
      </div>
    </button>
  );
}
