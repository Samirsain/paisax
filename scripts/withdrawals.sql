ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS balance_type VARCHAR(16) DEFAULT 'main';
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS method TEXT NOT NULL DEFAULT 'BANK';
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS idempotency_key UUID;
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS dispatch_state TEXT;
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS next_check_at TIMESTAMPTZ;
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS gateway_transaction_id TEXT;
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS gateway_response JSONB;
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS gateway_checked_at TIMESTAMPTZ;
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS withdrawals_user_idempotency_idx
  ON withdrawals (user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS withdrawals_user_created_idx ON withdrawals (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS withdrawals_reconciliation_idx
  ON withdrawals (next_check_at) WHERE dispatch_state IS NOT NULL AND status = 'PENDING';

CREATE TABLE IF NOT EXISTS withdrawal_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  withdrawal_id TEXT NOT NULL REFERENCES withdrawals(id),
  event TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS withdrawal_events_transaction_idx ON withdrawal_events (withdrawal_id, id);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('user', 'admin')),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  CHECK ((role = 'user') = (user_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS auth_sessions_user_idx ON auth_sessions (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS auth_sessions_expiry_idx ON auth_sessions (expires_at);
