-- Simulated payments and independent credit accounting. All amounts in USD cents.
CREATE TABLE IF NOT EXISTS money_controls (
  singleton boolean primary key default true check (singleton), credits boolean not null default true,
  box boolean not null default true, changed_at timestamptz not null default now(), actor text
);
INSERT INTO money_controls(singleton) VALUES(true) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS money_payments (
  id text PRIMARY KEY, user_id text NOT NULL, kind text NOT NULL CHECK(kind IN ('credits','box')),
  ref text NOT NULL, amount integer NOT NULL CHECK(amount > 0), points integer NOT NULL CHECK(points >= 0),
  currency text NOT NULL DEFAULT 'USD', gateway text NOT NULL DEFAULT 'simulator', 
  status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','pending','paid','review','closed','refunded','partial')),
  accepted text UNIQUE, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
  paid_at timestamptz, checked_at timestamptz, UNIQUE(user_id,kind,ref)
);
CREATE INDEX IF NOT EXISTS money_by_user ON money_payments(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS money_attempts (
 id text PRIMARY KEY, payment_id text NOT NULL REFERENCES money_payments, outcome text NOT NULL,
 status text NOT NULL DEFAULT 'pending', created_at timestamptz NOT NULL DEFAULT now(), 
 checks int NOT NULL DEFAULT 0,next_check timestamptz NOT NULL DEFAULT now()+interval '15 seconds'
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_attempt ON money_attempts(payment_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS money_due ON money_attempts(next_check) WHERE status='pending';
CREATE TABLE IF NOT EXISTS money_receipts (
 id text PRIMARY KEY, attempt_id text NOT NULL REFERENCES money_attempts, payment_id text NOT NULL REFERENCES money_payments, 
 amount integer NOT NULL CHECK(amount>0), currency text NOT NULL, paid_at timestamptz NOT NULL,
 decision text NOT NULL CHECK(decision IN ('accepted','duplicate','review')), dispute text NOT NULL DEFAULT 'none', 
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS money_accept_once ON money_receipts(payment_id) WHERE decision='accepted';
CREATE TABLE IF NOT EXISTS money_refunds (
 id text PRIMARY KEY, payment_id text NOT NULL REFERENCES money_payments, receipt_id text NOT NULL REFERENCES money_receipts,
 user_id text NOT NULL, amount integer NOT NULL CHECK(amount > 0), reason text NOT NULL, 
 state text NOT NULL DEFAULT 'requested' CHECK(state IN ('requested','pending','succeeded','failed','declined')),
 request_key text NOT NULL UNIQUE, actor text, memo text, outcome text, revoke int CHECK(revoke >= 0),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), 
 next_check timestamptz NOT NULL DEFAULT now()+interval '15 seconds'
);
CREATE INDEX IF NOT EXISTS money_refunds_by_receipt ON money_refunds(receipt_id,state);
CREATE TABLE IF NOT EXISTS money_events (
 id text PRIMARY KEY, external_id text NOT NULL, payload jsonb NOT NULL,
 received_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz
);
CREATE INDEX IF NOT EXISTS money_event_pending ON money_events(received_at) WHERE processed_at IS NULL;
CREATE TABLE IF NOT EXISTS money_exceptions (
 id text PRIMARY KEY, summary text NOT NULL, payment_id text, actor text, resolution text, 
 created_at timestamptz NOT NULL DEFAULT now(), closed_at timestamptz
);
CREATE TABLE IF NOT EXISTS money_statements (
 id text PRIMARY KEY, day date NOT NULL, statement jsonb NOT NULL, report jsonb NOT NULL, 
 created_at timestamptz NOT NULL DEFAULT now(), actor text NOT NULL
);
CREATE TABLE IF NOT EXISTS money_actions (
 id text PRIMARY KEY, actor text NOT NULL, action text NOT NULL, object_id text NOT NULL, 
 reason text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);

-- Per-source FIFO amounts. A refundable batch cannot consume another batch’s balance.
CREATE TABLE IF NOT EXISTS money_batches (
 id text PRIMARY KEY, user_id text NOT NULL, source text NOT NULL CHECK(source IN ('credits','box','manual')),
 issued integer NOT NULL CHECK (issued>0), available integer NOT NULL CHECK(available>=0),
 reserved integer NOT NULL DEFAULT 0 CHECK(reserved>=0), frozen integer NOT NULL DEFAULT 0 CHECK(frozen>=0),
 spent integer NOT NULL DEFAULT 0 CHECK(spent>=0), withdrawn integer NOT NULL DEFAULT 0 CHECK(withdrawn>=0),
 created_at timestamptz NOT NULL DEFAULT now(), blocked boolean NOT NULL DEFAULT false, 
 CHECK(issued = available + reserved + frozen + spent + withdrawn)
);
CREATE INDEX IF NOT EXISTS money_fifo ON money_batches(user_id,source,created_at,id);
CREATE TABLE IF NOT EXISTS money_jobs (
 user_id text NOT NULL, task_id text NOT NULL, points int NOT NULL CHECK(points > 0),
 state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','spent','released','reversed')),
 PRIMARY KEY(user_id,task_id)
);
CREATE TABLE IF NOT EXISTS money_holds (
 user_id text NOT NULL, task_id text NOT NULL, batch_id text NOT NULL REFERENCES money_batches,
 points int NOT NULL CHECK(points>0), PRIMARY KEY(user_id,task_id,batch_id),
 FOREIGN KEY(user_id,task_id) REFERENCES money_jobs
);
CREATE TABLE IF NOT EXISTS money_moves (
 serial bigserial PRIMARY KEY, batch_id text NOT NULL REFERENCES money_batches, user_id text NOT NULL, 
 action text NOT NULL, reference text NOT NULL, from_bucket text NOT NULL, to_bucket text NOT NULL, 
 points integer NOT NULL CHECK(points>0), balance_after integer NOT NULL CHECK(balance_after>=0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), CHECK(from_bucket<>to_bucket),
 UNIQUE(batch_id,action,reference,from_bucket,to_bucket)
);
CREATE INDEX IF NOT EXISTS money_history ON money_moves(user_id,serial DESC);
