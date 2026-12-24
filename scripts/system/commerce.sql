-- Sandbox fulfillment is isolated from the public catalog. Only the active signature
-- can grant access to a printable package. Files are separately private in storage.
CREATE TABLE IF NOT EXISTS pp_box_drafts (
 id text PRIMARY KEY, user_id text NOT NULL REFERENCES users, pet_id text NOT NULL REFERENCES pets,
 tier text NOT NULL, revision integer NOT NULL, body jsonb NOT NULL, proofs jsonb, 
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS pp_box_work ON pp_box_drafts(user_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS pp_box_quotes (
 id text PRIMARY KEY, draft text NOT NULL REFERENCES pp_box_drafts, revision integer NOT NULL,
 user_id text NOT NULL REFERENCES users, address jsonb NOT NULL, amounts jsonb NOT NULL,
 expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(draft,revision)
);
CREATE TABLE IF NOT EXISTS pp_box_orders (
 id text PRIMARY KEY, user_id text NOT NULL REFERENCES users, pet_id text NOT NULL REFERENCES pets, 
 payment text NOT NULL, total int NOT NULL CHECK(total>0), stage text NOT NULL, 
 revision int NOT NULL DEFAULT 1, data jsonb NOT NULL,
 paid_at timestamptz, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS pp_box_buyer ON pp_box_orders(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS pp_box_ops ON pp_box_orders(stage,updated_at);
CREATE TABLE IF NOT EXISTS pp_box_signatures (
 id text PRIMARY KEY, order_id text NOT NULL REFERENCES pp_box_orders,
 quote_id text UNIQUE NOT NULL REFERENCES pp_box_quotes, signer text NOT NULL REFERENCES users,
 version int NOT NULL, doc jsonb NOT NULL, digest text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(order_id,version)
);
CREATE TABLE IF NOT EXISTS pp_box_jobs (
 id text PRIMARY KEY, order_id text NOT NULL REFERENCES pp_box_orders, version int NOT NULL,
 run text NOT NULL, assigned text[], status text NOT NULL DEFAULT 'queued',
 lease text, expires_at timestamptz, attempts int NOT NULL DEFAULT 0, error text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(order_id,run)
);
CREATE INDEX IF NOT EXISTS pp_box_queue ON pp_box_jobs(status,created_at);
CREATE TABLE IF NOT EXISTS pp_box_packs (
 id text PRIMARY KEY, order_id text NOT NULL REFERENCES pp_box_orders, run text NOT NULL, 
 factory text NOT NULL, file_id text NOT NULL REFERENCES files, digest text NOT NULL, 
 expires_at timestamptz, issued_to text, revoked boolean NOT NULL DEFAULT false,
 received_at timestamptz, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(order_id,run,factory)
);
CREATE TABLE IF NOT EXISTS pp_box_events (
 id bigserial PRIMARY KEY, order_id text NOT NULL REFERENCES pp_box_orders, actor text NOT NULL,
 event text NOT NULL, details jsonb NOT NULL DEFAULT '{}', public_label text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS pp_box_history ON pp_box_events(order_id,id);
CREATE TABLE IF NOT EXISTS pp_box_tracking (
 carrier text NOT NULL, number text NOT NULL, order_id text NOT NULL REFERENCES pp_box_orders,
 run text NOT NULL, PRIMARY KEY(carrier,number)
);
