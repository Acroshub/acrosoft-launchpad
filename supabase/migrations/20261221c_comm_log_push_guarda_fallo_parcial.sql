-- El historial de push de Comunicaciones marcaba «enviado» cuando al menos un dispositivo lo aceptaba y descartaba el
-- error de los demás. Un dispositivo podía fallar siempre (Apple o Google rechazando) sin que nadie lo notara.
-- Ahora, si hay un error, se guarda aunque el estado sea «sent» (el helper lo manda solo en fallos parciales).

create or replace function public.comm_log_push(
  p_user_ids uuid[], p_title text, p_body text, p_ok boolean, p_error text,
  p_source text, p_automation_id uuid, p_account_id uuid
) returns void
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare v_admin uuid := public.get_admin_user_id(); v_phone text; v_email text;
begin
  if v_admin is null or (p_user_ids is not null and not (v_admin = any (p_user_ids))) then
    return;
  end if;
  select public.comm_phone_key(coalesce(nullif(bp.contact_phone, ''), bp.whatsapp)) into v_phone
    from public.crm_business_profile bp where bp.user_id = v_admin;
  if v_phone is null then
    select lower(email) into v_email from auth.users where id = v_admin;
  end if;
  if v_phone is null and v_email is null then
    return;
  end if;
  insert into public.crm_comm_messages (channel, direction, source, account_id, phone, email, subject, body, status, error, automation_id)
  values ('push', 'out', case when p_source = 'automation' then 'automation' else 'system' end,
          coalesce(p_account_id, v_admin), v_phone, v_email, nullif(left(p_title, 200), ''),
          coalesce(nullif(p_body, ''), p_title, ''), case when p_ok then 'sent' else 'failed' end,
          nullif(left(p_error, 300), ''), p_automation_id);
end; $$;

revoke all on function public.comm_log_push(uuid[], text, text, boolean, text, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.comm_log_push(uuid[], text, text, boolean, text, text, uuid, uuid) to service_role;
