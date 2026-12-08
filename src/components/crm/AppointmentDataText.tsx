import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

/** Los datos que la persona llenó al agendar, como texto listo para copiar. */
const AppointmentDataText = ({ text }: { text: string }) => {
  const [copied, setCopied] = useState(false);
  if (!text) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("No se pudo copiar. Selecciona el texto y cópialo a mano.");
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-semibold">Datos del formulario</p>
        <button
          type="button"
          onClick={copy}
          className="flex items-center gap-1.5 text-[11px] font-semibold rounded-lg px-2.5 py-1.5 bg-primary/10 text-primary hover:bg-primary/20 transition-colors shrink-0"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          {copied ? "Copiado" : "Copiar"}
        </button>
      </div>
      <p className="bg-secondary/40 border rounded-xl px-3 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words select-text">
        {text}
      </p>
    </div>
  );
};

export default AppointmentDataText;
