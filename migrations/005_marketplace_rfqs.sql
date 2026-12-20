CREATE TABLE IF NOT EXISTS public.marketplace_rfqs (
  id text PRIMARY KEY,
  buyer_id text NOT NULL REFERENCES public.traders(id) ON DELETE CASCADE,
  product_name text NOT NULL CHECK (char_length(product_name) BETWEEN 2 AND 160),
  category text NOT NULL DEFAULT '',
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL DEFAULT 'piece',
  details text NOT NULL DEFAULT '',
  region text NOT NULL DEFAULT '',
  district text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','quoted','accepted','closed','expired')),
  expires_at timestamptz NOT NULL,
  accepted_quote_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.marketplace_rfq_quotes (
  id text PRIMARY KEY,
  rfq_id text NOT NULL REFERENCES public.marketplace_rfqs(id) ON DELETE CASCADE,
  seller_id text NOT NULL REFERENCES public.traders(id) ON DELETE CASCADE,
  unit_price_tzs bigint NOT NULL CHECK (unit_price_tzs > 0),
  available_quantity numeric(14,3) NOT NULL CHECK (available_quantity > 0),
  delivery_days integer CHECK (delivery_days IS NULL OR delivery_days BETWEEN 0 AND 365),
  terms text NOT NULL DEFAULT '',
  expires_at timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(rfq_id,seller_id)
);
DO $
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='marketplace_rfqs_accepted_quote_fk') THEN
    ALTER TABLE public.marketplace_rfqs
      ADD CONSTRAINT marketplace_rfqs_accepted_quote_fk
      FOREIGN KEY (accepted_quote_id) REFERENCES public.marketplace_rfq_quotes(id) ON DELETE SET NULL;
  END IF;
END $rfq$;
CREATE INDEX IF NOT EXISTS idx_marketplace_rfqs_open
  ON public.marketplace_rfqs(status,category,region,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_marketplace_rfqs_buyer
  ON public.marketplace_rfqs(buyer_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_marketplace_rfq_quotes_seller
  ON public.marketplace_rfq_quotes(seller_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_marketplace_rfq_quotes_rfq
  ON public.marketplace_rfq_quotes(rfq_id,created_at DESC);