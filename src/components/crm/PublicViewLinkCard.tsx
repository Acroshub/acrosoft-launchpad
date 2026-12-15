import { useState } from "react";
import { Copy, Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useRevealCalendarViewPassword, useSetCalendarViewPassword, useUpdateCalendarConfig } from "@/hooks/useCrmData";

const MIN_PASSWORD = 6;

/** 64 caracteres hexadecimales aleatorios (dos UUID v4 sin guiones). */
const newToken = () => `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, "");

/** Activar (siempre con contraseña), copiar, cambiar o apagar el link público de solo lectura de un calendario. */
const PublicViewLinkCard = ({ calendarId, token, code, canEdit }: { calendarId: string; token: string | null; code?: string | null; canEdit: boolean }) => {
  const updateConfig = useUpdateCalendarConfig();
  const setViewPassword = useSetCalendarViewPassword();
  const [confirming, setConfirming] = useState<"rotate" | "disable" | null>(null);
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const reveal = useRevealCalendarViewPassword();
  // undefined = oculta; null = no hay copia que mostrar; texto = la contraseña guardada.
  const [saved, setSaved] = useState<string | null | undefined>(undefined);
  // El link largo de siempre sigue funcionando (hay quien ya lo tiene); el corto es el que se comparte.
  const url = token ? `${window.location.origin}/calendario/${token}` : "";
  const shortUrl = code ? `${window.location.origin}/c/${code}` : "";

  const save = async (value: string | null, message: string) => {
    try {
      await updateConfig.mutateAsync({ id: calendarId, public_view_token: value });
      if (!value) setSaved(undefined);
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
      setSaved(undefined);
    } catch {
      toast.error("No se pudo guardar la contraseña");
    }
  };

  const toggleSaved = async () => {
    if (saved !== undefined) return setSaved(undefined);
    try {
      setSaved(await reveal.mutateAsync(calendarId));
    } catch {
      toast.error("No se pudo obtener la contraseña");
    }
  };

  const savedPassword = (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" className="text-xs gap-1.5" disabled={reveal.isPending} onClick={toggleSaved}>
          {reveal.isPending ? <Loader2 size={12} className="animate-spin" /> : saved !== undefined ? <EyeOff size={12} /> : <Eye size={12} />}
          {saved !== undefined ? "Ocultar contraseña" : "Ver contraseña"}
        </Button>
        {saved && (
          <>
            <code className="bg-secondary/40 border rounded-lg px-3 py-1.5 text-sm break-all select-all">{saved}</code>
            <button
              type="button"
              onClick={() => { navigator.clipboard.writeText(saved); toast.success("Contraseña copiada"); }}
              className="flex items-center gap-1.5 text-[11px] font-medium border rounded-lg px-3 py-1.5 bg-background hover:bg-secondary transition-all"
            >
              <Copy size={12} /> Copiar
            </button>
          </>
        )}
      </div>
      {saved === null && (
        <p className="text-xs text-muted-foreground">
          Esta contraseña se creó antes de que se pudiera ver. Guárdala de nuevo abajo (puede ser la misma).
        </p>
      )}
    </div>
  );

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
          ? "Al guardarla, todos tendrán que ingresarla de nuevo."
          : "Quien pueda editar este calendario podrá verla aquí: no uses una contraseña personal."}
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
              El link actual dejará de funcionar para todos los que lo tengan, tanto el corto como el largo.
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
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 bg-secondary/40 border rounded-xl px-4 py-3">
            <a href={shortUrl || url} target="_blank" rel="noreferrer" className="text-sm font-medium text-primary hover:underline truncate flex-1">
              {shortUrl || url}
            </a>
            <button
              onClick={() => { navigator.clipboard.writeText(shortUrl || url); toast.success("Link copiado"); }}
              className="flex items-center gap-1.5 text-[11px] font-medium border rounded-lg px-3 py-1.5 bg-background hover:bg-secondary transition-all shrink-0"
            >
              <Copy size={12} /> Copiar
            </button>
          </div>
          {shortUrl && (
            <div className="flex items-center gap-2 px-1">
              <p className="text-[11px] text-muted-foreground truncate flex-1" title={url}>
                Link largo (el de siempre, sigue funcionando): {url}
              </p>
              <button
                onClick={() => { navigator.clipboard.writeText(url); toast.success("Link largo copiado"); }}
                className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground shrink-0"
              >
                <Copy size={11} /> Copiar
              </button>
            </div>
          )}
        </div>
      )}

      {token && canEdit && savedPassword}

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
