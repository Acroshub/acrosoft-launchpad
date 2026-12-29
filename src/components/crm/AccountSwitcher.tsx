import { useState } from "react";
import { ArrowLeft, Check, ChevronsUpDown, UserRound } from "lucide-react";
import StaffLoginList from "@/components/crm/StaffLoginList";
import { useAccount, type Account } from "@/hooks/accountContext";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import AccountAvatar from "@/components/crm/AccountAvatar";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";

/** Para buscar sin importar mayúsculas ni tildes. */
const plain = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Selector de cuenta en la parte superior del menú. Solo aparece con más de una. */
const AccountSwitcher = () => {
  const ctx = useAccount();
  const [open, setOpen] = useState(false);
  const [pickingStaff, setPickingStaff] = useState(false);
  if (!ctx || ctx.accounts.length < 2) return null;

  const { account, accounts, switchAccount, viewAsStaff } = ctx;
  const groups = [
    { heading: "Cuenta principal", items: accounts.filter((a) => a.isMain) },
    { heading: "Subcuentas", items: accounts.filter((a) => !a.isMain && !a.suspended) },
    { heading: "Pausadas", items: accounts.filter((a) => !a.isMain && a.suspended) },
  ].filter((g) => g.items.length > 0);

  const choose = (id: string) => {
    setOpen(false);
    if (id !== account.id) switchAccount(id);
  };

  return (
    <div className="px-3 pb-3 shrink-0">
      <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setPickingStaff(false); }}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`Cambiar de cuenta. Cuenta actual: ${account.name}`}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl border bg-card hover:bg-secondary/80 transition-colors text-left"
          >
            <AccountAvatar id={account.id} name={account.name} className="w-8 h-8 text-xs" />
            <span className="flex-1 min-w-0">
              <span className="block text-xs font-semibold text-foreground truncate leading-tight">{account.name}</span>
              <span className="block text-[11px] text-muted-foreground mt-0.5 truncate">
                {account.isMain ? "Cuenta principal" : account.suspended ? "Subcuenta pausada" : "Subcuenta"}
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
          <Command
            key={pickingStaff ? "staff" : "cuentas"}
            filter={(_value, search, keywords) => (plain((keywords ?? []).join(" ")).includes(plain(search)) ? 1 : 0)}
          >
            {pickingStaff && viewAsStaff ? (
              <>
                <button
                  type="button"
                  onClick={() => setPickingStaff(false)}
                  className="flex items-center gap-2 px-3 py-2 border-b text-xs font-semibold text-muted-foreground hover:text-foreground"
                >
                  <ArrowLeft size={13} /> Cuentas
                </button>
                <StaffLoginList accounts={accounts} onChoose={(email) => { setOpen(false); viewAsStaff(email); }} />
              </>
            ) : (
            <>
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
                        <AccountAvatar id={a.id} name={a.name} className={`w-7 h-7 text-[11px] ${a.suspended ? "opacity-50" : ""}`} />
                        <span className={`flex-1 min-w-0 truncate ${active ? "font-semibold text-primary" : a.suspended ? "text-muted-foreground" : "text-foreground"}`}>
                          {a.name}
                        </span>
                        {active && <Check size={14} className="text-primary shrink-0" />}
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              ))}
            </CommandList>
            {viewAsStaff && (
              <button
                type="button"
                onClick={() => setPickingStaff(true)}
                className="w-full flex items-center gap-2.5 px-4 py-3 border-t text-sm font-medium hover:bg-secondary transition-colors"
              >
                <UserRound size={15} className="text-muted-foreground" /> Login as Staff
              </button>
            )}
            </>
            )}
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
};

export default AccountSwitcher;
