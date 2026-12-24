CREATE TABLE IF NOT EXISTS creative_skills (
 kind text PRIMARY KEY CHECK(kind IN ('portrait','stickers')),
 active integer NOT NULL DEFAULT 1, previous integer, candidate integer,
 audience text[] NOT NULL DEFAULT '{}',paused boolean NOT NULL DEFAULT false,
 reason text,updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO creative_skills(kind) VALUES ('portrait'),('stickers') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS creative_versions (
 kind text NOT NULL REFERENCES creative_skills(kind),version integer NOT NULL,
 recipe jsonb NOT NULL, author_id text REFERENCES users,created_at timestamptz NOT NULL DEFAULT now(),
 approved boolean NOT NULL DEFAULT false,review jsonb,PRIMARY KEY(kind,version)
);
INSERT INTO creative_versions(kind,version,recipe,approved) VALUES
 ('portrait',1,'{"name":"Signature portrait","points":4,"prompt":"A collector’s portrait, expressive eyes, bust framed centrally, both ears fully visible.","cap":10000,"cost":100,"window":24,"sample":5,"threshold":60}',true),
 ('stickers',1,'{"name":"Six tiny replies","points":6,"prompt":"Sticker character with a clean readable contour, strong silhouette and playful expression.","cap":30000,"cost":600,"window":24,"sample":5,"threshold":60}',true)
 ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS creative_projects (
 id text PRIMARY KEY,user_id text NOT NULL REFERENCES users,pet_id text NOT NULL REFERENCES pets,kind text NOT NULL REFERENCES creative_skills,
 rev integer NOT NULL DEFAULT 1, data jsonb NOT NULL,updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS creative_owners ON creative_projects(user_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS creative_jobs (
 id text PRIMARY KEY, user_id text NOT NULL REFERENCES users,pet_id text NOT NULL REFERENCES pets,
 project_id text REFERENCES creative_projects,source_id text NOT NULL REFERENCES assets,reference_id text REFERENCES assets,
 request_key text NOT NULL, fingerprint text NOT NULL,
 kind text NOT NULL,version integer NOT NULL,config jsonb NOT NULL,brief jsonb NOT NULL,
 engine text NOT NULL,mode text NOT NULL CHECK(mode IN ('trial','paid','edit','repair','test')),
 status text NOT NULL CHECK(status IN ('queued','working','checking','review','unknown','done','failed')),
 parent_id text REFERENCES creative_jobs,points integer NOT NULL CHECK(points>=0),
 cost integer NOT NULL DEFAULT 0, allow_cost integer NOT NULL DEFAULT 0, batch text,
 lease text,lease_until timestamptz, error text,reruns integer NOT NULL DEFAULT 0,
 result jsonb, preview_id text REFERENCES files,art_id text REFERENCES assets,
 created_at timestamptz NOT NULL DEFAULT now(),finished_at timestamptz,unlocked_at timestamptz,expires_at timestamptz,
 warned boolean NOT NULL DEFAULT false,
 FOREIGN KEY(kind,version) REFERENCES creative_versions, UNIQUE(user_id,request_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS creative_one_trial ON creative_jobs(user_id) WHERE mode='trial' AND status!='failed';
CREATE INDEX IF NOT EXISTS creative_library ON creative_jobs(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS creative_queue ON creative_jobs(status,created_at) WHERE status NOT IN ('failed','done');
CREATE INDEX IF NOT EXISTS creative_budget ON creative_jobs(kind,version,created_at);
CREATE TABLE IF NOT EXISTS creative_steps (
 job_id text NOT NULL REFERENCES creative_jobs,slot integer NOT NULL,
 token text NOT NULL UNIQUE,file_id text REFERENCES files,provider_ref text,
 started_at timestamptz NOT NULL DEFAULT now(),finished_at timestamptz,
 PRIMARY KEY(job_id,slot)
);
CREATE TABLE IF NOT EXISTS creative_files (
 file_id text PRIMARY KEY REFERENCES files, job_id text NOT NULL REFERENCES creative_jobs, expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS creative_derived ON creative_files(job_id);
CREATE TABLE IF NOT EXISTS creative_issues (
 id text PRIMARY KEY, job_id text NOT NULL REFERENCES creative_jobs,
 problem text NOT NULL,status text NOT NULL DEFAULT 'open',
 reply text,created_at timestamptz DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS creative_issue ON creative_issues(job_id) WHERE status='open';
