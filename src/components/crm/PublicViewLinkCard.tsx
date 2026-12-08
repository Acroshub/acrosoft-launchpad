import { useState } from "react";
import { Copy, Eye, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useUpdateCalendarConfig } from "@/hooks/useCrmData";

/** 64 caracteres hexadecimales aleatorios (dos UUID v4 sin guiones). */
const newToken = () => `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, "");

/** Activar, copiar, cambiar o apagar el link público de solo lectura de un calendario. */
const PublicViewLinkCard = ({ calendarId, token, canEdit }: { calendarId: string; token: string | null; canEdit: boolean }) => {
  const updateConfig = useUpdateCalendarConfig();
  const [confirming, setConfirming] = useState<"rotate" | "disable" | null>(null);
  const url = token ? `${window.location.origin}/calendario/${token}` : "";

  const save = async (value: string | null, message: string) => {
    try {
      await updateConfig.mutateAsync({ id: calendarId, public_view_token: value });
      toast.success(message);
    } catch {
      toast.error("No se pudo actualizar el link");
    } finally {
      setConfirming(null);
    }
  };

  return (
    <div className="bg-card border rounded-2xl p-6 space-y-3">
      <Dialog open={!!confirming} onOpenChange={(open) => { if (!open) setConfirming(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{confirming === "rotate" ? "¿Generar un link nuevo?" : "¿Desactivar el link?"}</DialogTitle>
            <DialogDescription>El link actual dejará de funcionar para todos los que lo tengan.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setConfirming(null)}>Cancelar</Button>
            <Button
              disabled={updateConfig.isPending}
              onClick={() => confirming === "rotate" ? save(newToken(), "Link nuevo generado") : save(null, "Link desactivado")}
            >
              {updateConfig.isPending && <Loader2 size={14} className="animate-spin mr-2" />}
              {confirming === "rotate" ? "Generar" : "Desactivar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <div className="flex items-center gap-2">
        <Eye size={15} className="text-muted-foreground" />
        <h2 className="text-sm font-semibold">Link público de solo lectura</h2>
      </div>
      <p className="text-xs text-muted-foreground">
        Muestra las citas de este calendario sin iniciar sesión y sin poder cambiar nada.
        Cualquiera que tenga el link verá los datos que llenó cada persona (nombre, teléfono, dirección, etc.).
      </p>

      {token ? (
        <>
          <div className="flex items-center gap-2 bg-secondary/40 border rounded-xl px-4 py-3">
            <a href={url} target="_blank" rel="noreferrer" className="text-sm font-medium text-primary hover:underline truncate flex-1">
              {url}
            </a>
            <button
              onClick={() => { navigator.clipboard.writeText(url); toast.success("Link copiado"); }}
              className="flex items-center gap-1.5 text-[11px] font-medium border rounded-lg px-3 py-1.5 bg-background hover:bg-secondary transition-all shrink-0"
            >
              <Copy size={12} /> Copiar
            </button>
          </div>
          {canEdit && (
            <div className="flex gap-2">
              <Button variant="outline" size="sm" className="text-xs" onClick={() => setConfirming("rotate")}>Generar link nuevo</Button>
              <Button variant="outline" size="sm" className="text-xs text-muted-foreground" onClick={() => setConfirming("disable")}>Desactivar</Button>
            </div>
          )}
        </>
      ) : canEdit ? (
        <Button size="sm" className="text-xs gap-1.5" disabled={updateConfig.isPending} onClick={() => save(newToken(), "Link público activado")}>
          {updateConfig.isPending && <Loader2 size={12} className="animate-spin" />}
          Activar link público
        </Button>
      ) : (
        <p className="text-xs text-muted-foreground">El link está desactivado. No tienes permiso para activarlo.</p>
      )}
    </div>
  );
};

export default PublicViewLinkCard;
