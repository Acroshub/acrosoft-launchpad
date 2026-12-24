-- Expandlogy: cerrar una tabla solo la manda al grupo «Ocultos» (sigue editable, con las tarifas del año), y el
-- link de pago es uno solo para todas, junto al link público.

alter table public.crm_work_statements
  add column payment_url text check (payment_url ~* '^https?://' and length(payment_url) <= 2000);

-- Conserva el link de pago ya puesto en alguna tabla (primero la visible en el link; si no, la más reciente)
insert into public.crm_work_statements (user_id, payment_url)
select distinct on (t.user_id) t.user_id, t.payment_url
from public.crm_work_sheets t
left join public.crm_work_statements s on s.user_id = t.user_id
where t.payment_url is not null
order by t.user_id, (t.id = s.public_sheet_id) desc nulls last, t.created_at desc
on conflict (user_id) do update set payment_url = excluded.payment_url;

alter table public.crm_work_sheets drop constraint crm_work_sheets_closed;
alter table public.crm_work_sheets rename column closed_at to hidden_at;
alter table public.crm_work_sheets drop column payment_url, drop column paid_at, drop column rates;

create or replace function public.get_work_statement(p_token text)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', t.name,
    'payment_url', s.payment_url,
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'work_date', e.work_date, 'job', e.job, 'description', e.description,
        'kind', e.kind, 'minutes', e.minutes, 'amount', e.amount
      ) order by e.work_date desc, e.created_at desc, e.id)
      from public.crm_work_entries e
      where e.sheet_id = t.id
    ), '[]'::jsonb),
    'rates', coalesce((
      select jsonb_agg(jsonb_build_object(
        'year', r.year, 'normal_rate', r.normal_rate, 'overtime_rate', r.overtime_rate) order by r.year)
      from public.crm_work_rates r
      where r.user_id = t.user_id and exists (
        select 1 from public.crm_work_entries e
        where e.sheet_id = t.id and e.kind <> 'project' and extract(year from e.work_date) = r.year)
    ), '[]'::jsonb)
  )
  from public.crm_work_statements s
  join public.crm_work_sheets t on t.id = s.public_sheet_id and t.user_id = s.user_id
  where s.public_token = p_token
$$;
