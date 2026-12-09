-- Mi Negocio ya no guarda Preguntas Frecuentes. La Edge Function ai-agent dejó de leer la columna
-- antes de este cambio (ninguna cuenta tenía FAQs guardadas ahí).
alter table public.crm_business_profile drop column if exists agent_faq;
