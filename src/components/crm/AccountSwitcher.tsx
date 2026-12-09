import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { useAccount, type Account } from "@/hooks/accountContext";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";

const COLORS = ["#1877F2", "#0a57d0", "#00a884", "#9B59B6", "#E67E22", "#E91E63", "#3498DB", "#2ECC71"];

const colorFor = (id: string) => {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = id.charCodeAt(i) + ((h << 5) - h);
  return COLORS[Math.abs(h) % COLORS.length];
};

/** Para buscar sin importar mayúsculas ni tildes. */
const plain = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const Initial = ({ account, className }: { account: Account; className: string }) => (
  <span
    aria-hidden
    className={`rounded-lg flex items-center justify-center text-white font-bold shrink-0 ${className}`}
    style={{ backgroundColor: colorFor(account.id) }}
  >
    {account.name.trim()[0]?.toUpperCase() ?? "?"}
  </span>
);

/** Selector de cuenta en la parte superior del menú. Solo aparece con más de una. */
const AccountSwitcher = () => {
  const ctx = useAccount();
  const [open, setOpen] = useState(false);
  if (!ctx || ctx.accounts.length < 2) return null;

  const { account, accounts, switchAccount } = ctx;
  const groups = [
    { heading: "Cuenta principal", items: accounts.filter((a) => a.isMain) },
    { heading: "Subcuentas", items: accounts.filter((a) => !a.isMain) },
  ].filter((g) => g.items.length > 0);

  const choose = (id: string) => {
    setOpen(false);
    if (id !== account.id) switchAccount(id);
  };

  return (
    <div className="px-3 pb-3 shrink-0">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`Cambiar de cuenta. Cuenta actual: ${account.name}`}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl border bg-card hover:bg-secondary/80 transition-colors text-left"
          >
            <Initial account={account} className="w-8 h-8 text-xs" />
            <span className="flex-1 min-w-0">
              <span className="block text-xs font-semibold text-foreground truncate leading-tight">{account.name}</span>
              <span className="block text-[11px] text-muted-foreground mt-0.5 truncate">
                {account.isMain ? "Cuenta principal" : "Subcuenta"}
              </span>
            </span>
            <ChevronsUpDown size={14} className="text-muted-foreground shrink-0" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-72 max-w-[calc(100vw-1.5rem)] p-0 rounded-2xl overflow-hidden"
          // En el celular, enfocar el buscador abriría el teclado encima de la lista
          onOpenAutoFocus={(e) => {
            if (window.matchMedia("(pointer: coarse)").matches) e.preventDefault();
          }}
        >
          <Command filter={(_value, search, keywords) => (plain((keywords ?? []).join(" ")).includes(plain(search)) ? 1 : 0)}>
            <CommandInput placeholder="Buscar cuenta…" className="text-base md:text-sm" />
            <CommandList className="max-h-[min(24rem,55vh)]">
              <CommandEmpty>No hay cuentas con ese nombre.</CommandEmpty>
              {groups.map((group) => (
                <CommandGroup key={group.heading} heading={group.heading}>
                  {group.items.map((a) => {
                    const active = a.id === account.id;
                    return (
                      <CommandItem
                        key={a.id}
                        value={a.id}
                        keywords={[a.name]}
                        onSelect={() => choose(a.id)}
                        aria-current={active}
                        title={a.name}
                        className="gap-2.5 rounded-xl py-2 cursor-pointer data-[selected=true]:bg-secondary data-[selected=true]:text-foreground"
                      >
                        <Initial account={a} className="w-7 h-7 text-[11px]" />
                        <span className={`flex-1 min-w-0 truncate ${active ? "font-semibold text-primary" : "text-foreground"}`}>
                          {a.name}
                        </span>
                        {a.suspended && <span className="text-[10px] text-destructive shrink-0">Suspendida</span>}
                        {active && <Check size={14} className="text-primary shrink-0" />}
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
};

export default AccountSwitcher;
