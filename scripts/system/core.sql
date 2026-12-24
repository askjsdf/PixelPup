CREATE TABLE IF NOT EXISTS users (
 id text PRIMARY KEY,email text NOT NULL UNIQUE,role text NOT NULL DEFAULT 'buyer'
 CHECK(role IN ('buyer','owner','operator','creator','factory','warehouse')),
 created_at timestamptz NOT NULL DEFAULT now(), disabled boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS challenges(
 id text PRIMARY KEY,email text NOT NULL,verifier text NOT NULL,expires timestamptz NOT NULL,
 failures int NOT NULL DEFAULT 0,closed boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS challenges_email ON challenges(email,created_at DESC);
CREATE TABLE IF NOT EXISTS sessions(
 token text PRIMARY KEY,user_id text NOT NULL REFERENCES users,expires timestamptz NOT NULL,
 created_at timestamptz DEFAULT now());
CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(user_id);
CREATE TABLE IF NOT EXISTS pets(
 id text PRIMARY KEY,user_id text NOT NULL REFERENCES users,name text NOT NULL, details jsonb NOT NULL DEFAULT '{}',
 archived boolean NOT NULL DEFAULT false,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),revision int NOT NULL DEFAULT 1);
CREATE INDEX IF NOT EXISTS pets_owner ON pets(user_id);
CREATE TABLE IF NOT EXISTS files(
 id text PRIMARY KEY,user_id text NOT NULL REFERENCES users, mime text NOT NULL,name text NOT NULL,
 size integer NOT NULL,digest text NOT NULL,private boolean NOT NULL DEFAULT false,deleted boolean NOT NULL DEFAULT false,created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS assets(
 id text PRIMARY KEY,user_id text NOT NULL REFERENCES users,pet_id text NOT NULL REFERENCES pets,file_id text NOT NULL REFERENCES files,
 kind text NOT NULL,printable boolean DEFAULT false,label text NOT NULL,expires_at timestamptz,details jsonb NOT NULL DEFAULT '{}',deleted boolean NOT NULL DEFAULT false,created_at timestamptz DEFAULT now());
CREATE INDEX IF NOT EXISTS asset_lookup ON assets(user_id,pet_id,created_at DESC);
CREATE TABLE IF NOT EXISTS pp_audit(id bigserial PRIMARY KEY,user_id text,action text NOT NULL,ref text,details jsonb,created_at timestamptz DEFAULT now());
CREATE INDEX IF NOT EXISTS pp_audit_object ON pp_audit(ref,id);
CREATE TABLE IF NOT EXISTS pp_notifications(id text PRIMARY KEY,user_id text NOT NULL,kind text NOT NULL,message text NOT NULL,link text,seen boolean DEFAULT false,created_at timestamptz DEFAULT now());
CREATE INDEX IF NOT EXISTS pp_inbox ON pp_notifications(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS pp_queue(id text PRIMARY KEY,kind text NOT NULL,body jsonb NOT NULL,attempts int DEFAULT 0,available timestamptz DEFAULT now(),lease text,done timestamptz,failed text);
CREATE INDEX IF NOT EXISTS pp_ready ON pp_queue(kind,available) WHERE done IS NULL;
CREATE TABLE IF NOT EXISTS pp_mail(id text PRIMARY KEY,user_id text NOT NULL,body jsonb NOT NULL,created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS pp_work(id text PRIMARY KEY,user_id text NOT NULL REFERENCES users,category text NOT NULL,revision int NOT NULL DEFAULT 1,data jsonb NOT NULL DEFAULT '{}',updated_at timestamptz DEFAULT now());
CREATE INDEX IF NOT EXISTS pp_working ON pp_work(user_id,category,updated_at DESC);
CREATE TABLE IF NOT EXISTS pp_tickets(id text PRIMARY KEY,user_id text NOT NULL,category text NOT NULL,ref text NOT NULL,body text NOT NULL,
 status text NOT NULL DEFAULT 'open', assignee text,reply text,followup timestamptz,minutes int DEFAULT 0,
 created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS catalog_config(id text PRIMARY KEY,data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS pp_versions(id bigserial PRIMARY KEY,kind text NOT NULL,ref text NOT NULL,user_id text NOT NULL,data jsonb NOT NULL,created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS pp_posts(id text PRIMARY KEY,type text NOT NULL,state text NOT NULL,draft jsonb NOT NULL,published jsonb,updated_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS pp_consents(id text PRIMARY KEY,user_id text NOT NULL,purpose text NOT NULL,ref text NOT NULL,version text NOT NULL,created_at timestamptz DEFAULT now(),revoked timestamptz,expiry timestamptz);
CREATE TABLE IF NOT EXISTS pp_events(id text PRIMARY KEY,user_id text,kind text NOT NULL,ref text NOT NULL,created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS pp_limits(key text PRIMARY KEY,hits int NOT NULL,expires timestamptz NOT NULL);
ALTER TABLE pp_tickets ADD COLUMN IF NOT EXISTS occurrences int NOT NULL DEFAULT 1;
CREATE TABLE IF NOT EXISTS pp_messages(
 id bigserial PRIMARY KEY, ticket_id text NOT NULL REFERENCES pp_tickets(id),
 author text NOT NULL CHECK(author IN ('buyer','staff')),body text NOT NULL, created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pp_thread ON pp_messages(ticket_id,id);
CREATE INDEX IF NOT EXISTS pp_cases_owner ON pp_tickets(user_id,status,category);
CREATE INDEX IF NOT EXISTS pp_permission ON pp_consents(user_id,purpose,ref);
CREATE INDEX IF NOT EXISTS pp_messages_by_date ON pp_tickets(status,followup);

-- S2.6: one short-lived upload receipt per owner/pet/content. Chunks are never public files.
CREATE TABLE IF NOT EXISTS pp_uploads (
 id text PRIMARY KEY, user_id text NOT NULL REFERENCES users, pet_id text NOT NULL REFERENCES pets,
 digest text NOT NULL, mime text NOT NULL, size integer NOT NULL CHECK (size BETWEEN 12 AND 12582912),
 received integer NOT NULL DEFAULT 0 CHECK (received BETWEEN 0 AND size),
 asset_id text REFERENCES assets, consent_version text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours',
 UNIQUE (user_id, pet_id, digest)
);
CREATE INDEX IF NOT EXISTS pp_uploads_expiry ON pp_uploads(expires_at);
CREATE TABLE IF NOT EXISTS pp_upload_chunks (
 upload_id text NOT NULL REFERENCES pp_uploads ON DELETE CASCADE,
 start_byte integer NOT NULL CHECK(start_byte >= 0),
 payload bytea NOT NULL CHECK(octet_length(payload) BETWEEN 1 AND 221184),
 PRIMARY KEY(upload_id, start_byte)
);

-- Buyer OTP delivery receipts. Never persist the code, message or provider auth.
CREATE TABLE IF NOT EXISTS pp_login_delivery (
 challenge_id text PRIMARY KEY REFERENCES challenges(id) ON DELETE CASCADE,
 channel text NOT NULL CHECK (channel IN ('local','resend')),
 state text NOT NULL CHECK (state IN ('sending','accepted','delivered','delayed','failed','unknown')),
 remote_id text, checked_at timestamptz NOT NULL DEFAULT now(), attempts int NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS pp_login_expiry ON challenges(expires);

-- Staff logins never accept a buyer session or the legacy shared credential.
CREATE TABLE IF NOT EXISTS pp_staff_mfa(
 user_id text PRIMARY KEY REFERENCES users, credential_id text NOT NULL, last_step bigint NOT NULL
);
CREATE TABLE IF NOT EXISTS pp_staff_sessions(
 token text PRIMARY KEY, user_id text NOT NULL REFERENCES users, credential_id text NOT NULL,
 role text NOT NULL CHECK (role IN ('owner','operator','creator','factory','warehouse')),
 verified_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS pp_staff_owner ON pp_staff_sessions(user_id);

-- A project may begin as an idea. Versions point at private assets, never at file URLs.
CREATE TABLE IF NOT EXISTS pp_project_roles (
 id text PRIMARY KEY, user_id text NOT NULL REFERENCES users, pet_id text NOT NULL REFERENCES pets,
 reference_id text NOT NULL REFERENCES assets, style text NOT NULL CHECK(style IN ('ink','wash')),
 features text NOT NULL, version int NOT NULL CHECK(version>0), parent_id text REFERENCES pp_project_roles,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,pet_id,style,version)
);
CREATE TABLE IF NOT EXISTS pp_projects (
 id text PRIMARY KEY, user_id text NOT NULL REFERENCES users, revision int NOT NULL CHECK(revision>0),
 name text NOT NULL, entry text NOT NULL CHECK(entry IN ('photo','bandana','creative','box')),
 target text CHECK(target='bandana'), placement jsonb NOT NULL,
 pet_id text REFERENCES pets, asset_id text REFERENCES assets, role_id text REFERENCES pp_project_roles,
 creative_id text, creative_version int, box_id text, box_version int,
 original text, copied_from text REFERENCES pp_projects, updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK (pet_id IS NOT NULL OR (asset_id IS NULL AND role_id IS NULL AND creative_id IS NULL AND box_id IS NULL)),
 CHECK (role_id IS NULL OR asset_id IS NOT NULL), UNIQUE(user_id,original)
);
CREATE INDEX IF NOT EXISTS pp_projects_owner ON pp_projects(user_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS pp_project_versions (
 project_id text NOT NULL REFERENCES pp_projects, revision int NOT NULL, snapshot jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(project_id, revision)
);

-- Login help is independent of any customer record. Only a private reference unlocks the reply.
CREATE TABLE IF NOT EXISTS pp_access_help (
 id text PRIMARY KEY, lookup_hash text NOT NULL UNIQUE, body text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), reply text, replied_at timestamptz, agent text REFERENCES users
);
CREATE INDEX IF NOT EXISTS pp_help_pending ON pp_access_help(created_at) WHERE replied_at IS NULL;
