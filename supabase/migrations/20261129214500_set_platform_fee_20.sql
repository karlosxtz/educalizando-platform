-- Regra comercial vigente: 20% sobre cada venda para a plataforma (80% para o criador), sem taxa fixa.
BEGIN;

ALTER TABLE public.platform_settings
  ALTER COLUMN platform_fee_percentage SET DEFAULT 20.00,
  ALTER COLUMN platform_fixed_fee SET DEFAULT 0.00;

UPDATE public.platform_settings
SET platform_fee_percentage = 20.00,
    platform_fixed_fee = 0.00,
    updated_at = NOW(),
    updated_by = 'fee_policy_20_percent';

COMMIT;
