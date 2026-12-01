-- Histórico persistente de envios em massa do Super Admin via WhatsApp
BEGIN;

CREATE TABLE IF NOT EXISTS public.admin_whatsapp_broadcast_deliveries (
  contact_id TEXT PRIMARY KEY,
  contact_name TEXT NOT NULL,
  contact_role TEXT NOT NULL CHECK (contact_role IN ('creator', 'client')),
  phone_label TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
  error_message TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.admin_whatsapp_broadcast_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_whatsapp_broadcast_deliveries FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.admin_whatsapp_broadcast_deliveries TO service_role;

COMMIT;
