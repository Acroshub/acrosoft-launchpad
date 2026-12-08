-- Limpieza 2026-12-08: se eliminan los productos físicos del CRM.
-- Los productos nuevos son siempre digitales (antes el valor por defecto era 'fisico').
alter table public.crm_products alter column product_kind set default 'archivo';

-- Sin este índice, borrar conversaciones en masa recorre toda la tabla de mensajes
-- por cada fila borrada (FK reply_to_id ON DELETE SET NULL).
create index if not exists idx_wa_messages_reply_to
  on public.crm_wa_messages (reply_to_id) where reply_to_id is not null;
