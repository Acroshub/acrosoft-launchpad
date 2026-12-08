import { Check } from "lucide-react";
import { useAccount } from "@/hooks/accountContext";

/** Lista de cuentas dentro del menú del perfil. Solo aparece con más de una. */
const AccountSwitcher = () => {
  const ctx = useAccount();
  if (!ctx || ctx.accounts.length < 2) return null;

  return (
    <>
      <p className="px-3.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/60">
        Cambiar de cuenta
      </p>
      <div className="max-h-56 overflow-y-auto">
        {ctx.accounts.map((a) => {
          const active = a.id === ctx.account.id;
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => ctx.switchAccount(a.id)}
              aria-current={active}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-left hover:bg-secondary/80 transition-colors"
            >
              <span className={`flex-1 min-w-0 truncate ${active ? "font-semibold text-primary" : "text-foreground"}`}>
                {a.name}
              </span>
              {a.suspended && <span className="text-[10px] text-destructive shrink-0">Suspendida</span>}
              {active && <Check size={14} className="text-primary shrink-0" />}
            </button>
          );
        })}
      </div>
      <div className="h-px bg-border my-1" />
    </>
  );
};

export default AccountSwitcher;
