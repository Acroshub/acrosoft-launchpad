import { FileText, ChevronRight } from "lucide-react";
import { useWaTemplates } from "@/hooks/useCrmData";
import { isSendableTemplate } from "@/lib/waTemplates";
import { openSettingsTab } from "@/lib/crmNav";
import CrmWaCampaigns from "@/components/crm/CrmWaCampaigns";

// ─────────────────────────────────────────────────────────────────────────────
// Envíos Masivos — un mensaje a muchos contactos, cuando tú lo decides.
//
// El seguimiento automático («si no responde en X horas…») ahora es el
// disparador «Sin respuesta» de Automatizaciones. Las plantillas se crean en
// Ajustes › Plantillas de WhatsApp; aquí solo se eligen las aprobadas.
// ─────────────────────────────────────────────────────────────────────────────

export default function CrmWaOutbound() {
  const { data: templates = [] } = useWaTemplates();
  const approved = templates.filter(t => t.local_status === "APPROVED" && isSendableTemplate(t)).length;

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => openSettingsTab("plantillas")}
        className="w-full flex items-center gap-3 p-3 rounded-xl border border-border bg-card hover:border-primary/40 hover:bg-muted/30 transition-all text-left"
      >
        <div className="w-8 h-8 rounded-xl bg-secondary flex items-center justify-center shrink-0">
          <FileText size={15} className="text-muted-foreground" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium leading-tight">Plantillas</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {approved} aprobada{approved !== 1 ? "s" : ""} · gestionar en Ajustes
          </p>
        </div>
        <ChevronRight size={14} className="shrink-0 text-muted-foreground/30" />
      </button>

      <CrmWaCampaigns />
    </div>
  );
}
