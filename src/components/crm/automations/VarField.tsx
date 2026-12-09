import { useRef, useState } from "react";
import { Braces } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { VarDef, VarGroup } from "../../../../supabase/functions/_shared/automation-core";
import { VAR_GROUP_LABEL } from "./automationLabels";

/** Botón que lista las variables disponibles y devuelve la elegida. */
export const VariablePicker = ({ vars, onPick, label = "Insertar variable" }: { vars: VarDef[]; onPick: (key: string) => void; label?: string }) => {
  const [open, setOpen] = useState(false);
  const groups = Array.from(new Set(vars.map((v) => v.group))) as VarGroup[];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:text-primary/80 transition-colors">
          <Braces size={12} /> {label}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-0">
        <div className="max-h-72 overflow-y-auto py-1">
          {groups.map((g) => (
            <div key={g} className="py-1">
              <p className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{VAR_GROUP_LABEL[g]}</p>
              {vars.filter((v) => v.group === g).map((v) => (
                <button
                  key={v.key}
                  type="button"
                  onClick={() => { onPick(v.key); setOpen(false); }}
                  className="w-full text-left px-3 py-1.5 text-xs hover:bg-secondary transition-colors flex items-center justify-between gap-2"
                >
                  <span className="truncate">{v.label}</span>
                  <span className="text-[10px] text-muted-foreground font-mono truncate max-w-[45%]">{v.key}</span>
                </button>
              ))}
            </div>
          ))}
          {!vars.length && <p className="px-3 py-3 text-xs text-muted-foreground">Elige primero un disparador.</p>}
        </div>
      </PopoverContent>
    </Popover>
  );
};

/** Input o textarea con el selector de variables: la variable se inserta donde está el cursor. */
export const VarField = ({
  label, value, onChange, vars, placeholder, multiline = false, rows = 4, hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  vars: VarDef[];
  placeholder?: string;
  multiline?: boolean;
  rows?: number;
  hint?: string;
}) => {
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const insert = (key: string) => {
    const el = ref.current;
    const token = `{{${key}}}`;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    onChange(value.slice(0, start) + token + value.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-foreground">{label}</label>
        <VariablePicker vars={vars} onPick={insert} />
      </div>
      {multiline ? (
        <Textarea ref={ref} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} rows={rows} className="resize-none" />
      ) : (
        <Input ref={ref} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-9" />
      )}
      {hint && <p className="text-[11px] text-muted-foreground leading-snug">{hint}</p>}
    </div>
  );
};
