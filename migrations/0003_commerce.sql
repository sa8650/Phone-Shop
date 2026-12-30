CREATE TABLE delivery_zones (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  division TEXT NOT NULL DEFAULT '',
  district TEXT NOT NULL DEFAULT '',
  fee_minor INTEGER NOT NULL CHECK (fee_minor >= 0),
  free_over_minor INTEGER,
  min_days INTEGER NOT NULL DEFAULT 1,
  max_days INTEGER NOT NULL DEFAULT 3,
  instructions TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_zones_district ON delivery_zones (district, is_active);

CREATE TABLE carts (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE,
  coupon_code TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_carts_updated ON carts (updated_at);

CREATE TABLE cart_items (
  cart_id TEXT NOT NULL REFERENCES carts (id) ON DELETE CASCADE,
  variant_id TEXT NOT NULL REFERENCES product_variants (id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 20),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (cart_id, variant_id)
);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  invoice_number TEXT NOT NULL DEFAULT '',
  checkout_key TEXT UNIQUE,
  guest_access_hash TEXT,
  cart_id TEXT,
  user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  payment_status TEXT NOT NULL DEFAULT 'unpaid',
  payment_method TEXT NOT NULL DEFAULT 'cod',
  payment_method_label TEXT NOT NULL DEFAULT '',
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  division TEXT NOT NULL DEFAULT '',
  district TEXT NOT NULL,
  area TEXT NOT NULL,
  address_line TEXT NOT NULL,
  postal_code TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  delivery_method TEXT NOT NULL DEFAULT 'courier' CHECK (delivery_method IN ('courier', 'pickup')),
  delivery_zone_id TEXT,
  delivery_fee_minor INTEGER NOT NULL DEFAULT 0,
  subtotal_minor INTEGER NOT NULL DEFAULT 0,
  discount_minor INTEGER NOT NULL DEFAULT 0,
  tax_minor INTEGER NOT NULL DEFAULT 0,
  total_minor INTEGER NOT NULL DEFAULT 0,
  advance_expected_minor INTEGER NOT NULL DEFAULT 0,
  coupon_id TEXT,
  coupon_code TEXT NOT NULL DEFAULT '',
  stock_released INTEGER NOT NULL DEFAULT 0,
  cancel_reason TEXT NOT NULL DEFAULT '',
  cancel_note TEXT NOT NULL DEFAULT '',
  cancelled_by TEXT NOT NULL DEFAULT '',
  cancelled_at INTEGER,
  placed_ip_hash TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  confirmed_at INTEGER,
  delivered_at INTEGER,
  completed_at INTEGER
);
CREATE INDEX idx_orders_status ON orders (status, created_at DESC);
CREATE INDEX idx_orders_user ON orders (user_id, created_at DESC);
CREATE INDEX idx_orders_phone ON orders (phone, created_at DESC);
CREATE INDEX idx_orders_created ON orders (created_at DESC);
CREATE INDEX idx_orders_payment ON orders (payment_status, payment_method);

CREATE TABLE order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  product_id TEXT REFERENCES products (id) ON DELETE SET NULL,
  variant_id TEXT REFERENCES product_variants (id) ON DELETE SET NULL,
  product_slug TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  variant_name TEXT NOT NULL DEFAULT '',
  sku TEXT NOT NULL DEFAULT '',
  condition TEXT NOT NULL DEFAULT 'new',
  unit_price_minor INTEGER NOT NULL CHECK (unit_price_minor >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  line_total_minor INTEGER NOT NULL CHECK (line_total_minor >= 0),
  image_asset_id TEXT REFERENCES media_assets (id) ON DELETE SET NULL,
  spec_summary TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_order_items_order ON order_items (order_id);
CREATE INDEX idx_order_items_product ON order_items (product_id);

CREATE TABLE order_events (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  from_status TEXT NOT NULL DEFAULT '',
  to_status TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  actor_id TEXT REFERENCES users (id) ON DELETE SET NULL,
  actor_kind TEXT NOT NULL DEFAULT 'system',
  metadata TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_order_events_order ON order_events (order_id, created_at);

CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  method TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'advance' CHECK (kind IN ('advance', 'balance', 'cod', 'refund')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  status TEXT NOT NULL DEFAULT 'awaiting_verification' CHECK (status IN ('awaiting_verification', 'verified', 'rejected', 'collected', 'refunded')),
  reference TEXT NOT NULL DEFAULT '',
  sender_number TEXT NOT NULL DEFAULT '',
  proof_asset_id TEXT REFERENCES media_assets (id) ON DELETE SET NULL,
  note TEXT NOT NULL DEFAULT '',
  rejection_reason TEXT NOT NULL DEFAULT '',
  verified_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  verified_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_payments_order ON payments (order_id, created_at);
CREATE INDEX idx_payments_status ON payments (status, created_at DESC);
CREATE INDEX idx_payments_reference ON payments (reference);

CREATE TABLE deliveries (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  courier_name TEXT NOT NULL DEFAULT '',
  consignment_number TEXT NOT NULL DEFAULT '',
  tracking_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ready', 'shipped', 'out_for_delivery', 'delivered', 'failed', 'returned')),
  fee_minor INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  shipped_at INTEGER,
  delivered_at INTEGER,
  created_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_deliveries_order ON deliveries (order_id);

CREATE TABLE return_requests (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  order_item_id TEXT NOT NULL,
  user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'rejected', 'received', 'refunded', 'withdrawn')),
  evidence_asset_id TEXT REFERENCES media_assets (id) ON DELETE SET NULL,
  refund_amount_minor INTEGER NOT NULL DEFAULT 0,
  decision_note TEXT NOT NULL DEFAULT '',
  handled_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  resolved_at INTEGER
);
CREATE INDEX idx_returns_status ON return_requests (status, created_at DESC);
CREATE INDEX idx_returns_order ON return_requests (order_id);

CREATE TABLE coupons (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL COLLATE NOCASE UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL CHECK (kind IN ('percent', 'fixed')),
  percent_off INTEGER CHECK (percent_off IS NULL OR percent_off BETWEEN 1 AND 90),
  amount_off_minor INTEGER CHECK (amount_off_minor IS NULL OR amount_off_minor > 0),
  min_order_minor INTEGER NOT NULL DEFAULT 0,
  max_discount_minor INTEGER,
  starts_at INTEGER,
  ends_at INTEGER,
  usage_limit INTEGER,
  per_customer_limit INTEGER,
  used_count INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK ((kind = 'percent' AND percent_off IS NOT NULL) OR (kind = 'fixed' AND amount_off_minor IS NOT NULL))
);

CREATE TABLE coupon_categories (
  coupon_id TEXT NOT NULL REFERENCES coupons (id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
  PRIMARY KEY (coupon_id, category_id)
);

CREATE TABLE coupon_products (
  coupon_id TEXT NOT NULL REFERENCES coupons (id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  PRIMARY KEY (coupon_id, product_id)
);

CREATE TABLE coupon_uses (
  id TEXT PRIMARY KEY,
  coupon_id TEXT NOT NULL REFERENCES coupons (id) ON DELETE CASCADE,
  order_id TEXT NOT NULL UNIQUE,
  user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
  discount_minor INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_coupon_uses_coupon ON coupon_uses (coupon_id, created_at DESC);

CREATE TABLE banners (
  id TEXT PRIMARY KEY,
  placement TEXT NOT NULL DEFAULT 'home_hero' CHECK (placement IN ('home_hero', 'home_strip', 'category', 'checkout')),
  eyebrow TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  image_asset_id TEXT REFERENCES media_assets (id) ON DELETE SET NULL,
  link TEXT NOT NULL DEFAULT '',
  cta_label TEXT NOT NULL DEFAULT '',
  tone TEXT NOT NULL DEFAULT 'ink' CHECK (tone IN ('ink', 'brand', 'accent', 'paper')),
  position INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  starts_at INTEGER,
  ends_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_banners_placement ON banners (placement, is_active, position);

CREATE TABLE homepage_sections (
  id TEXT PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  heading TEXT NOT NULL DEFAULT '',
  subheading TEXT NOT NULL DEFAULT '',
  config TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(config)),
  position INTEGER NOT NULL DEFAULT 0,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);
