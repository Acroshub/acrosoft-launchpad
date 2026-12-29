-- «Login as Staff»: para mostrar a un co-admin como lo que es, el superadmin necesita saber quiénes lo son.
create or replace function public.co_admin_emails()
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(lower(u.email)), '{}')
    from public.crm_co_admins c join auth.users u on u.id = c.user_id
   where public.is_acrosoft_admin();
$$;
revoke all on function public.co_admin_emails() from public, anon;
grant execute on function public.co_admin_emails() to authenticated;
