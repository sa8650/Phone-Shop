ALTER TABLE banners ADD COLUMN image_mobile_asset_id TEXT REFERENCES media_assets (id) ON DELETE SET NULL;
ALTER TABLE banners ADD COLUMN alt_text TEXT NOT NULL DEFAULT '';
ALTER TABLE banners ADD COLUMN slot TEXT NOT NULL DEFAULT '' CHECK (slot IN ('', 'hero_side', 'offers'));
UPDATE banners SET slot = 'offers' WHERE placement = 'home_strip' AND slot = '';

CREATE TABLE payment_methods (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'custom' CHECK (kind IN ('mfs', 'crypto', 'bank', 'custom')),
  instructions TEXT NOT NULL DEFAULT '',
  account_number TEXT NOT NULL DEFAULT '',
  account_name TEXT NOT NULL DEFAULT '',
  bank_name TEXT NOT NULL DEFAULT '',
  network TEXT NOT NULL DEFAULT '',
  requirements TEXT NOT NULL DEFAULT '["reference"]' CHECK (json_valid(requirements)),
  position INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_payment_methods_active ON payment_methods (is_active, position);

INSERT INTO payment_methods (id, code, label, kind, requirements, position, is_active, created_at, updated_at) VALUES
  ('pm_bkash', 'bkash', 'bKash', 'mfs', '["reference", "senderNumber"]', 10, 0, 0, 0),
  ('pm_nagad', 'nagad', 'Nagad', 'mfs', '["reference", "senderNumber"]', 20, 0, 0, 0),
  ('pm_rocket', 'rocket', 'Rocket', 'mfs', '["reference", "senderNumber"]', 30, 0, 0, 0),
  ('pm_bank', 'bank', 'Bank transfer', 'bank', '["reference"]', 40, 0, 0, 0);

UPDATE payment_methods SET
  is_active = COALESCE((SELECT json_extract(value, '$.payments.' || payment_methods.code || '.enabled') FROM settings WHERE key = 'shop'), 0),
  instructions = COALESCE((SELECT json_extract(value, '$.payments.' || payment_methods.code || '.instructions') FROM settings WHERE key = 'shop'), ''),
  account_number = COALESCE((SELECT json_extract(value, '$.payments.' || payment_methods.code || '.accountNumber') FROM settings WHERE key = 'shop'), ''),
  account_name = COALESCE((SELECT json_extract(value, '$.payments.' || payment_methods.code || '.accountName') FROM settings WHERE key = 'shop'), ''),
  bank_name = COALESCE((SELECT json_extract(value, '$.payments.' || payment_methods.code || '.bankName') FROM settings WHERE key = 'shop'), '');

CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  token_hash TEXT,
  user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
  guest_name TEXT NOT NULL DEFAULT '',
  guest_email TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'pending', 'closed')),
  staff_unread INTEGER NOT NULL DEFAULT 0,
  customer_unread INTEGER NOT NULL DEFAULT 0,
  last_message_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_conversations_status ON conversations (status, last_message_at DESC);
CREATE INDEX idx_conversations_user ON conversations (user_id, last_message_at DESC);
CREATE INDEX idx_conversations_token ON conversations (token_hash);

CREATE TABLE conversation_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  sender TEXT NOT NULL CHECK (sender IN ('customer', 'staff')),
  sender_user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  read_at INTEGER
);
CREATE INDEX idx_conversation_messages ON conversation_messages (conversation_id, created_at);
