-- Idempotency and lookup indexes for automated Trader Studio workflows.
CREATE UNIQUE INDEX IF NOT EXISTS idx_studio_customer_linked_trader
  ON public.studio_records (trader_id, (data->>'linkedTraderId'))
  WHERE record_type='customer' AND archived=false AND COALESCE(data->>'linkedTraderId','')<>'';
CREATE UNIQUE INDEX IF NOT EXISTS idx_studio_marketplace_sale_order
  ON public.studio_records (trader_id, (data->>'marketplaceOrderId'))
  WHERE record_type='sale' AND archived=false AND COALESCE(data->>'marketplaceOrderId','')<>'';
CREATE UNIQUE INDEX IF NOT EXISTS idx_studio_marketplace_invoice_order
  ON public.studio_records (trader_id, (data->>'marketplaceOrderId'))
  WHERE record_type='invoice' AND archived=false AND COALESCE(data->>'marketplaceOrderId','')<>'';
CREATE UNIQUE INDEX IF NOT EXISTS idx_studio_marketplace_delivery_order
  ON public.studio_records (trader_id, (data->>'marketplaceOrderId'))
  WHERE record_type='delivery' AND archived=false AND COALESCE(data->>'marketplaceOrderId','')<>'';
CREATE UNIQUE INDEX IF NOT EXISTS idx_studio_marketplace_stock_order
  ON public.studio_stock_movements (trader_id, reference_id, product_id)
  WHERE movement_type='sale' AND reference_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_business_status_created
  ON public.orders (business_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_trader_updated
  ON public.conversations (trader_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_unread_conversation
  ON public.messages (conversation_id, created_at DESC)
  WHERE read_at IS NULL;
