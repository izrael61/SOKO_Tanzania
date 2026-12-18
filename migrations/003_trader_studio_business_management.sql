CREATE TABLE IF NOT EXISTS public.studio_records (
  record_id text PRIMARY KEY,
  trader_id text NOT NULL REFERENCES public.traders(id) ON DELETE CASCADE,
  record_type text NOT NULL CHECK (record_type IN ('product','customer','supplier','branch','employee','sale','purchase','invoice','delivery','expense','income','promotion')),
  data jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(data) = 'object'),
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_studio_records_owner_type ON public.studio_records(trader_id, record_type, archived, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_studio_records_data_gin ON public.studio_records USING gin(data);
CREATE UNIQUE INDEX IF NOT EXISTS idx_studio_product_sku_owner ON public.studio_records(trader_id, lower((data ->> 'sku'))) WHERE record_type='product' AND archived=false AND COALESCE((data ->> 'sku'),'')<>'';
CREATE UNIQUE INDEX IF NOT EXISTS idx_studio_product_barcode_owner ON public.studio_records(trader_id, (data ->> 'barcode')) WHERE record_type='product' AND archived=false AND COALESCE((data ->> 'barcode'),'')<>'';
CREATE TABLE IF NOT EXISTS public.studio_stock_movements (
  movement_id text PRIMARY KEY,
  trader_id text NOT NULL REFERENCES public.traders(id) ON DELETE CASCADE,
  product_id text NOT NULL REFERENCES public.studio_records(record_id) ON DELETE RESTRICT,
  movement_type text NOT NULL CHECK (movement_type IN ('opening','purchase','sale','adjustment','return')),
  quantity_change numeric(14,3) NOT NULL CHECK (quantity_change <> 0),
  quantity_after numeric(14,3) NOT NULL CHECK (quantity_after >= 0),
  reference_id text,
  note text NOT NULL DEFAULT '',
  branch_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_studio_stock_owner_product_date ON public.studio_stock_movements(trader_id, product_id, created_at DESC);