import { useState } from "react";
import { Loader2, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useContactAdAccounts, useDeleteContactAdAccount, useSaveContactAdAccount } from "@/hooks/useCrmData";
import { AD_PLATFORMS, adPlatformLabel, normalizeAdUrl, shortAdUrl, type AdPlatform } from "@/lib/adAccounts";
import type { CrmContactAdAccount } from "@/lib/supabase";

/**
 * Cuentas publicitarias de un contacto (cualquiera, no solo clientes SaaS): un link por cuenta, de Facebook Ads o de Google Ads, y las que haga falta.
 * Filas en lectura; agregar y editar se hace en un diálogo con Guardar.
 */
const ContactAdAccounts = ({ contactId, userId, canEdit }: { contactId: string; userId: string; canEdit: boolean }) => {
  const { data: accounts = [], isLoading } = useContactAdAccounts(contactId);
  const save = useSaveContactAdAccount();
  const remove = useDeleteContactAdAccount();
  // null = cerrado; {} = cuenta nueva; con id = editando esa.
  const [editing, setEditing] = useState<Partial<CrmContactAdAccount> | null>(null);
  const [platform, setPlatform] = useState<AdPlatform>("facebook");
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const openDialog = (account?: CrmContactAdAccount) => {
    setEditing(account ?? {});
    setPlatform(account?.platform ?? "facebook");
    setUrl(account?.url ?? "");
    setError(null);
  };
  const closeDialog = () => { setEditing(null); setConfirmDelete(false); };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = normalizeAdUrl(url);
    if (!clean) { setError("Pega el link completo de la cuenta"); return; }
    try {
      await save.mutateAsync({ id: editing?.id, contactId, userId, platform, url: clean });
      closeDialog();
    } catch {
      toast.error("No se pudo guardar la cuenta publicitaria");
    }
  };

  const doDelete = async () => {
    if (!editing?.id) return;
    try {
      await remove.mutateAsync({ id: editing.id, contactId });
      closeDialog();
    } catch {
      toast.error("No se pudo quitar la cuenta publicitaria");
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-medium">Cuentas publicitarias</p>
        {canEdit && (
          <button
            onClick={() => openDialog()}
            className="flex items-center gap-1 text-[10px] border border-dashed rounded-full px-2 py-0.5 text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors"
          >
            <Plus size={9} /> Añadir
          </button>
        )}
      </div>

      {isLoading ? (
        <Loader2 size={14} className="animate-spin text-muted-foreground" />
      ) : accounts.length === 0 ? (
        <p className="text-xs text-muted-foreground">Ninguna todavía.</p>
      ) : (
        <div className="border rounded-xl overflow-hidden divide-y">
          {accounts.map((a) => (
            <div key={a.id} className="flex items-center gap-2 px-3 py-2.5">
              <span className="text-[11px] font-semibold shrink-0 w-[78px]">{adPlatformLabel(a.platform)}</span>
              <a href={a.url} target="_blank" rel="noreferrer" title={a.url} className="text-xs text-primary hover:underline truncate flex-1 min-w-0">
                {shortAdUrl(a.url)}
              </a>
              {canEdit && (
                <button
                  onClick={() => openDialog(a)}
                  aria-label={`Editar ${adPlatformLabel(a.platform)}`}
                  className="p-1 rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors shrink-0"
                >
                  <Pencil size={12} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(open) => { if (!open) closeDialog(); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Cuenta publicitaria</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Plataforma">
              {AD_PLATFORMS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={platform === p.id}
                  onClick={() => setPlatform(p.id)}
                  className={`h-10 rounded-xl border text-sm font-medium transition-colors ${
                    platform === p.id ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-secondary"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="space-y-1.5">
              <Input
                autoFocus
                // type="text": con type="url" el navegador no deja guardar un link pegado sin https://, que aquí se completa solo.
                type="text"
                inputMode="url"
                value={url}
                onChange={(e) => { setUrl(e.target.value); setError(null); }}
                placeholder="Link de la cuenta"
                aria-label="Link de la cuenta"
                className="h-10 text-base md:text-sm"
              />
              {error && <p className="text-xs text-destructive">{error}</p>}
            </div>
            <DialogFooter className="gap-2 sm:justify-between">
              {editing?.id ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-destructive hover:text-destructive"
                  disabled={remove.isPending}
                  // Primer toque pide confirmar; el segundo quita el link.
                  onClick={() => (confirmDelete ? doDelete() : setConfirmDelete(true))}
                >
                  {remove.isPending && <Loader2 size={14} className="animate-spin mr-2" />}
                  {confirmDelete ? "¿Quitar? Toca otra vez" : "Quitar"}
                </Button>
              ) : <span />}
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={closeDialog}>Cancelar</Button>
                <Button type="submit" disabled={save.isPending || !url.trim()}>
                  {save.isPending && <Loader2 size={14} className="animate-spin mr-2" />}
                  Guardar
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

    </div>
  );
};

export default ContactAdAccounts;
