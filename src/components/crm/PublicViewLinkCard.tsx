import { useState } from "react";
import { Copy, Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSetCalendarViewPassword, useUpdateCalendarConfig } from "@/hooks/useCrmData";

const MIN_PASSWORD = 6;

/** 64 caracteres hexadecimales aleatorios (dos UUID v4 sin guiones). */
const newToken = () => `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, "");

/** Activar (siempre con contraseña), copiar, cambiar o apagar el link público de solo lectura de un calendario. */
const PublicViewLinkCard = ({ calendarId, token, canEdit }: { calendarId: string; token: string | null; canEdit: boolean }) => {
  const updateConfig = useUpdateCalendarConfig();
  const setViewPassword = useSetCalendarViewPassword();
  const [confirming, setConfirming] = useState<"rotate" | "disable" | null>(null);
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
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

  const submitPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < MIN_PASSWORD || setViewPassword.isPending) return;
    try {
      await setViewPassword.mutateAsync({ calendarId, password });
      toast.success(token ? "Contraseña cambiada" : "Link público activado");
      setPassword("");
      setVisible(false);
    } catch {
      toast.error("No se pudo guardar la contraseña");
    }
  };

  const passwordForm = (
    <form onSubmit={submitPassword} className="space-y-1.5">
      <label htmlFor="public-view-password" className="text-xs font-medium text-muted-foreground">
        {token ? "Cambiar contraseña" : "Contraseña para ver el calendario"}
      </label>
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Input
            id="public-view-password"
            type={visible ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            maxLength={64}
            // Que el navegador no autocomplete aquí la contraseña de tu cuenta del CRM.
            autoComplete="new-password"
            placeholder={`Mínimo ${MIN_PASSWORD} caracteres`}
            className="h-10 pr-10 text-base md:text-sm"
          />
          <button
            type="button"
            onClick={() => setVisible(!visible)}
            aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
            className="absolute right-1 top-1 w-8 h-8 flex items-center justify-center text-muted-foreground hover:text-foreground"
          >
            {visible ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        </div>
        <Button type="submit" disabled={password.length < MIN_PASSWORD || setViewPassword.isPending} className="h-10 text-xs gap-1.5">
          {setViewPassword.isPending && <Loader2 size={12} className="animate-spin" />}
          {token ? "Guardar contraseña" : "Activar link público"}
        </Button>
      </div>
      <p className="text-[10px] text-muted-foreground">
        {token
          ? "Al cambiarla, todos tendrán que ingresar la nueva."
          : "Anótala: después no se puede ver, solo cambiar."}
      </p>
    </form>
  );

  return (
    <div className="bg-card border rounded-2xl p-6 space-y-3">
      <Dialog open={!!confirming} onOpenChange={(open) => { if (!open) setConfirming(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{confirming === "rotate" ? "¿Generar un link nuevo?" : "¿Desactivar el link?"}</DialogTitle>
            <DialogDescription>
              El link actual dejará de funcionar para todos los que lo tengan.
              {confirming === "rotate" ? " La contraseña se mantiene." : ""}
            </DialogDescription>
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
        Muestra las citas de este calendario sin usuario ni correo, solo con contraseña, y sin poder cambiar nada.
        Quien entre verá los datos que llenó cada persona (nombre, teléfono, dirección, etc.).
      </p>

      {token && (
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
      )}

      {canEdit ? passwordForm : !token && (
        <p className="text-xs text-muted-foreground">El link está desactivado. No tienes permiso para activarlo.</p>
      )}

      {token && canEdit && (
        <div className="flex gap-2">
          <Button variant="outline" size="sm" className="text-xs" onClick={() => setConfirming("rotate")}>Generar link nuevo</Button>
          <Button variant="outline" size="sm" className="text-xs text-muted-foreground" onClick={() => setConfirming("disable")}>Desactivar</Button>
        </div>
      )}
    </div>
  );
};

export default PublicViewLinkCard;
