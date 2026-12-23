-- La IA solo responde a los dueños de subcuenta (2026-12-23).
--
-- Con default_chat_mode = 'HUMAN' los chats nuevos nacen en manual, salvo los de dueños (whatsapp-webhook). Pero casi todo
-- cliente escribió ANTES de tener cuenta, así que su chat ya existía en manual y su asistente nunca le contestaría. Aquí,
-- cuando un número pasa a ser de un dueño (se crea su cuenta o se pone/cambia su teléfono), su chat pasa a IA una vez.
-- Después manda el botón del chat: si el superadmin lo toma en manual, se respeta.
create or replace function public._wa_owner_chat_to_ai()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_account uuid;
begin
  if tg_table_name = 'crm_client_accounts' then
    v_account := new.client_user_id;
  else
    if tg_op = 'UPDATE' and new.contact_phone is not distinct from old.contact_phone
       and new.whatsapp is not distinct from old.whatsapp then
      return null;
    end if;
    v_account := new.user_id;
  end if;

  update public.crm_wa_conversations c
     set mode = 'AI'
    from public.crm_client_accounts a
    join public.crm_business_profile bp on bp.user_id = a.client_user_id
   where a.client_user_id = v_account
     and c.user_id = a.admin_user_id
     and c.mode = 'HUMAN'
     and public.comm_phone_key(c.phone) in (public.comm_phone_key(bp.contact_phone), public.comm_phone_key(bp.whatsapp))
     and public.wa_owner_account(a.admin_user_id, c.phone) = v_account;
  return null;
exception when others then
  -- Nunca debe impedir crear la cuenta o guardar el perfil.
  raise warning '_wa_owner_chat_to_ai: %', sqlerrm;
  return null;
end;
$$;

revoke all on function public._wa_owner_chat_to_ai() from public, anon, authenticated;

drop trigger if exists wa_owner_chat_to_ai on public.crm_client_accounts;
create trigger wa_owner_chat_to_ai
  after insert on public.crm_client_accounts
  for each row execute function public._wa_owner_chat_to_ai();

drop trigger if exists wa_owner_chat_to_ai on public.crm_business_profile;
create trigger wa_owner_chat_to_ai
  after insert or update of contact_phone, whatsapp on public.crm_business_profile
  for each row execute function public._wa_owner_chat_to_ai();
