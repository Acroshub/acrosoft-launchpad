import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { supabase, type CrmStaff } from "@/lib/supabase";
import { SUPER_ADMIN_EMAIL } from "@/hooks/useAuth";
import type { Account } from "@/hooks/accountContext";
import { CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";

/** Lista de personas del staff para «Login as Staff»: una por correo, con las cuentas a las que entra. */
const StaffLoginList = ({ accounts, onChoose }: { accounts: Account[]; onChoose: (email: string) => void }) => {
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["crm_staff", "login_as"],
    queryFn: async () => {
      const { data, error } = await supabase.from("crm_staff").select("*").order("name");
      if (error) throw error;
      return data as CrmStaff[];
    },
  });

  const people = new Map<string, { name: string; accounts: string[]; inactive: boolean }>();
  for (const row of rows) {
    // Como el staff de verdad: las cuentas pausadas no se abren.
    const account = accounts.find((a) => a.id === row.owner_user_id && !a.suspended);
    if (!account) continue;
    const email = row.email.toLowerCase();
    // Nadie «entra como» el superadmin, solo como staff.
    if (email === SUPER_ADMIN_EMAIL) continue;
    const person = people.get(email) ?? { name: row.name, accounts: [], inactive: true };
    person.accounts.push(account.name);
    if (row.status !== "inactive") person.inactive = false;
    people.set(email, person);
  }

  return (
    <>
      <CommandInput placeholder="Buscar staff…" className="text-base md:text-sm" />
      <CommandList className="max-h-[min(24rem,55vh)]">
        {isLoading ? (
          <div className="flex justify-center py-6"><Loader2 size={18} className="animate-spin text-muted-foreground" /></div>
        ) : (
          <CommandEmpty>{people.size ? "No hay staff con ese nombre." : "Todavía no hay staff."}</CommandEmpty>
        )}
        <CommandGroup>
          {[...people].map(([email, person]) => (
            <CommandItem
              key={email}
              value={email}
              keywords={[person.name, email]}
              onSelect={() => onChoose(email)}
              className="flex-col items-start gap-0.5 rounded-xl py-2 cursor-pointer data-[selected=true]:bg-secondary data-[selected=true]:text-foreground"
            >
              <span className="w-full truncate">{person.name}{person.inactive ? " (inactivo)" : ""}</span>
              <span className="w-full truncate text-[11px] text-muted-foreground">{person.accounts.join(", ")}</span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </>
  );
};

export default StaffLoginList;
