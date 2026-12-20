-- SOKO Tanzania migration 005: B2B commerce, RFQ, storefronts and merchant access.
-- Additive only. Existing marketplace, accounts, orders and studio records are preserved.

ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS allow_wholesale BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS minimum_order_qty INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS quantity_increment INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS variant_id TEXT,
  ADD COLUMN IF NOT EXISTS unit_price_tzs BIGINT,
  ADD COLUMN IF NOT EXISTS rfq_id TEXT,
  ADD COLUMN IF NOT EXISTS quote_id TEXT;

ALTER TABLE public.business_profiles
  ADD COLUMN IF NOT EXISTS verification_submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verified_by TEXT,
  ADD COLUMN IF NOT EXISTS verification_rejection_reason TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.product_variants (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  business_id TEXT NOT NULL REFERENCES public.traders(id) ON DELETE CASCADE,
  sku TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  attributes JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(attributes)='object'),
  price_tzs BIGINT CHECK (price_tzs IS NULL OR price_tzs > 0),
  stock_qty INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  track_inventory BOOLEAN NOT NULL DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_variants_post_sku
  ON public.product_variants(post_id, lower(sku)) WHERE sku <> '';
CREATE INDEX IF NOT EXISTS idx_product_variants_business
  ON public.product_variants(business_id, post_id, is_active);

CREATE TABLE IF NOT EXISTS public.wholesale_price_tiers (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  variant_id TEXT REFERENCES public.product_variants(id) ON DELETE CASCADE,
  business_id TEXT NOT NULL REFERENCES public.traders(id) ON DELETE CASCADE,
  min_qty INTEGER NOT NULL CHECK (min_qty >= 1),
  max_qty INTEGER CHECK (max_qty IS NULL OR max_qty >= min_qty),
  unit_price_tzs BIGINT NOT NULL CHECK (unit_price_tzs > 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_wholesale_tiers_key
  ON public.wholesale_price_tiers(post_id, COALESCE(variant_id,''), min_qty);
CREATE INDEX IF NOT EXISTS idx_wholesale_tiers_lookup
  ON public.wholesale_price_tiers(post_id, variant_id, min_qty) WHERE is_active=true;

CREATE TABLE IF NOT EXISTS public.rfqs (
  id TEXT PRIMARY KEY,
  buyer_id TEXT NOT NULL REFERENCES public.traders(id) ON DELETE CASCADE,
  product_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  specifications TEXT NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL DEFAULT 'pieces',
  destination_region TEXT NOT NULL DEFAULT '',
  destination_district TEXT NOT NULL DEFAULT '',
  target_price_tzs BIGINT CHECK (target_price_tzs IS NULL OR target_price_tzs > 0),
  needed_by DATE,
  expires_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','awarded','closed','cancelled','expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rfqs_open_expiry
  ON public.rfqs(status, expires_at, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rfqs_buyer_created
  ON public.rfqs(buyer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.rfq_quotes (
  id TEXT PRIMARY KEY,
  rfq_id TEXT NOT NULL REFERENCES public.rfqs(id) ON DELETE CASCADE,
  seller_id TEXT NOT NULL REFERENCES public.traders(id) ON DELETE CASCADE,
  post_id TEXT NOT NULL REFERENCES public.posts(id) ON DELETE RESTRICT,
  variant_id TEXT REFERENCES public.product_variants(id) ON DELETE SET NULL,
  unit_price_tzs BIGINT NOT NULL CHECK (unit_price_tzs > 0),
  minimum_order_qty INTEGER NOT NULL DEFAULT 1 CHECK (minimum_order_qty >= 1),
  delivery_days INTEGER NOT NULL DEFAULT 7 CHECK (delivery_days BETWEEN 0 AND 365),
  delivery_fee_tzs BIGINT NOT NULL DEFAULT 0 CHECK (delivery_fee_tzs >= 0),
  valid_until TIMESTAMPTZ NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','expired','withdrawn')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(rfq_id, seller_id, post_id)
);
CREATE INDEX IF NOT EXISTS idx_rfq_quotes_buyer_seller_status
  ON public.rfq_quotes(rfq_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rfq_quotes_seller
  ON public.rfq_quotes(seller_id, created_at DESC);

ALTER TABLE public.orders
  ADD CONSTRAINT orders_variant_id_fkey FOREIGN KEY (variant_id)
    REFERENCES public.product_variants(id) ON DELETE SET NULL,
  ADD CONSTRAINT orders_rfq_id_fkey FOREIGN KEY (rfq_id)
    REFERENCES public.rfqs(id) ON DELETE SET NULL,
  ADD CONSTRAINT orders_quote_id_fkey FOREIGN KEY (quote_id)
    REFERENCES public.rfq_quotes(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_quote_unique
  ON public.orders(quote_id) WHERE quote_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.storefront_settings (
  trader_id TEXT PRIMARY KEY REFERENCES public.traders(id) ON DELETE CASCADE,
  tagline TEXT NOT NULL DEFAULT '',
  about TEXT NOT NULL DEFAULT '',
  cover_image_url TEXT NOT NULL DEFAULT '',
  accent_theme TEXT NOT NULL DEFAULT 'navy' CHECK (accent_theme IN ('navy','green','blue','charcoal')),
  featured_post_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(featured_post_ids)='array'),
  is_published BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.seller_verification_events (
  id BIGSERIAL PRIMARY KEY,
  trader_id TEXT NOT NULL REFERENCES public.traders(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL REFERENCES public.traders(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('submitted','verified','rejected','reopened')),
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_seller_verification_trader_created
  ON public.seller_verification_events(trader_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.staff_accounts (
  id TEXT PRIMARY KEY,
  trader_id TEXT NOT NULL REFERENCES public.traders(id) ON DELETE CASCADE,
  employee_record_id TEXT NOT NULL UNIQUE REFERENCES public.studio_records(record_id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('manager','sales','inventory','finance','delivery','marketing','viewer')),
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(permissions)='array'),
  active BOOLEAN NOT NULL DEFAULT true,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_accounts_owner_email
  ON public.staff_accounts(trader_id, lower(email));
CREATE INDEX IF NOT EXISTS idx_staff_accounts_owner_active
  ON public.staff_accounts(trader_id, active);

CREATE TABLE IF NOT EXISTS public.staff_sessions (
  session_id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES public.staff_accounts(id) ON DELETE CASCADE,
  expires_at BIGINT NOT NULL,
  revoked_at BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_staff_sessions_staff_expiry
  ON public.staff_sessions(staff_id, expires_at);
