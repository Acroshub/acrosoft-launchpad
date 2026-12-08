-- Se retiran los cobros con Stripe (2026-12-08). ebook_orders se conserva: soporte la usa para verificar compras.
select cron.unschedule('cleanup-checkout-attribution')
where exists (select 1 from cron.job where jobname = 'cleanup-checkout-attribution');
drop table if exists public.checkout_attribution;
drop table if exists public.crm_stripe_config;
