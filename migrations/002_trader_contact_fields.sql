-- Migration 002: Store trader phone separately from WhatsApp.
-- Safe to rerun on production and fresh installations.
ALTER TABLE public.traders
  ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';

UPDATE public.traders
SET phone = whatsapp
WHERE phone = '' AND whatsapp <> '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_traders_phone_unique
  ON public.traders (phone)
  WHERE phone <> '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_traders_email_unique
  ON public.traders (lower(email))
  WHERE email <> '';
