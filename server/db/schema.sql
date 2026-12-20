-- ============================================================================
-- CIE schema (PostgreSQL 13+)
--
-- Idempotent: safe to run on a fresh database AND on a database created by an
-- older version of this file. It never drops tables or user data. Upgrades are
-- done with CREATE ... IF NOT EXISTS, ADD COLUMN IF NOT EXISTS and by replacing
-- named CHECK constraints.
--
-- To wipe everything use `npm run db:reset` (runs reset.sql first).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Accounts
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id             SERIAL PRIMARY KEY,
  email          VARCHAR(254) NOT NULL UNIQUE,
  password_hash  TEXT         NOT NULL,
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS brands (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name         VARCHAR(120) NOT NULL,
  tone         TEXT         NOT NULL DEFAULT '',
  audience     TEXT         NOT NULL DEFAULT '',
  -- NULL = use the AI_PROVIDER environment default.
  ai_provider  VARCHAR(20)  CHECK (ai_provider IN ('openai', 'anthropic', 'gemini', 'simulated')),
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_brands_user ON brands (user_id);

-- Monitored RSS/Atom feeds and HTML pages.
CREATE TABLE IF NOT EXISTS sources (
  id               SERIAL PRIMARY KEY,
  brand_id         INTEGER      NOT NULL REFERENCES brands (id) ON DELETE CASCADE,
  type             VARCHAR(10)  NOT NULL CHECK (type IN ('rss', 'html')),
  url              TEXT         NOT NULL,
  name             VARCHAR(120) NOT NULL DEFAULT '',
  last_fetched_at  TIMESTAMPTZ,
  last_error       TEXT,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE (brand_id, url)
);

-- ---------------------------------------------------------------------------
-- Pipeline (original demo tables, extended)
-- Rows with brand_id IS NULL are public demo data shown on /demo.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS source_items (
  id               SERIAL PRIMARY KEY,
  title            VARCHAR(300) NOT NULL,
  url              TEXT         NOT NULL,
  source_name      VARCHAR(120) NOT NULL DEFAULT 'RSS Feed',
  content          TEXT         NOT NULL,
  status           VARCHAR(20)  NOT NULL DEFAULT 'NEW',
  category         VARCHAR(80),
  relevance_score  NUMERIC(4, 2) CHECK (relevance_score BETWEEN 0 AND 1),
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
ALTER TABLE source_items ADD COLUMN IF NOT EXISTS brand_id INTEGER REFERENCES brands (id) ON DELETE CASCADE;
ALTER TABLE source_items ADD COLUMN IF NOT EXISTS source_id INTEGER REFERENCES sources (id) ON DELETE SET NULL;
ALTER TABLE source_items ADD COLUMN IF NOT EXISTS relevance_reason TEXT;
ALTER TABLE source_items ADD COLUMN IF NOT EXISTS ai_provider VARCHAR(40);
ALTER TABLE source_items ADD COLUMN IF NOT EXISTS needs_review_reason TEXT;
ALTER TABLE source_items ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;
ALTER TABLE source_items DROP CONSTRAINT IF EXISTS source_items_status_check;
ALTER TABLE source_items ADD CONSTRAINT source_items_status_check
  CHECK (status IN ('NEW', 'CLASSIFIED', 'GENERATED', 'APPROVED'));

CREATE TABLE IF NOT EXISTS generated_contents (
  id               SERIAL PRIMARY KEY,
  source_item_id   INTEGER      NOT NULL REFERENCES source_items (id) ON DELETE CASCADE,
  platform         VARCHAR(20)  NOT NULL
                   CHECK (platform IN ('linkedin', 'x', 'facebook', 'instagram')),
  body             TEXT         NOT NULL,
  status           VARCHAR(20)  NOT NULL DEFAULT 'DRAFT',
  qc_score         NUMERIC(4, 2) CHECK (qc_score BETWEEN 0 AND 1),
  qc_passed        BOOLEAN,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
ALTER TABLE generated_contents ADD COLUMN IF NOT EXISTS media_url TEXT;
ALTER TABLE generated_contents ADD COLUMN IF NOT EXISTS qc_details JSONB;
ALTER TABLE generated_contents ADD COLUMN IF NOT EXISTS ai_provider VARCHAR(40);
ALTER TABLE generated_contents ADD COLUMN IF NOT EXISTS ai_model VARCHAR(80);
ALTER TABLE generated_contents ADD COLUMN IF NOT EXISTS review_reason TEXT;
-- Auto-generated poster / thumbnail (PNG served from /uploads/posters)
ALTER TABLE generated_contents ADD COLUMN IF NOT EXISTS poster_url TEXT;
ALTER TABLE generated_contents ADD COLUMN IF NOT EXISTS poster_template VARCHAR(40);
ALTER TABLE generated_contents ADD COLUMN IF NOT EXISTS poster_metadata JSONB;
ALTER TABLE generated_contents DROP CONSTRAINT IF EXISTS generated_contents_status_check;
ALTER TABLE generated_contents ADD CONSTRAINT generated_contents_status_check
  CHECK (status IN ('DRAFT', 'NEEDS_REVIEW', 'APPROVED', 'REJECTED', 'SCHEDULED', 'PUBLISHING', 'PUBLISHED', 'FAILED'));

CREATE TABLE IF NOT EXISTS pipeline_events (
  id               SERIAL PRIMARY KEY,
  source_item_id   INTEGER      REFERENCES source_items (id) ON DELETE CASCADE,
  event_type       VARCHAR(40)  NOT NULL,
  payload          JSONB        NOT NULL DEFAULT '{}'::jsonb,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_source_items_status       ON source_items (status);
CREATE INDEX IF NOT EXISTS idx_source_items_created_at   ON source_items (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_source_items_brand        ON source_items (brand_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_source_items_brand_url
  ON source_items (brand_id, url) WHERE brand_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_generated_contents_item   ON generated_contents (source_item_id);
CREATE INDEX IF NOT EXISTS idx_generated_contents_status ON generated_contents (status);
CREATE INDEX IF NOT EXISTS idx_pipeline_events_created   ON pipeline_events (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_pipeline_events_item      ON pipeline_events (source_item_id);

-- ---------------------------------------------------------------------------
-- Social platform connections (tokens are AES-256-GCM ciphertext, never plain)
-- facebook / instagram rows come from one Meta login (one row per Page / IG
-- business account); linkedin / x rows are one per member / user.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS platform_connections (
  id                       SERIAL PRIMARY KEY,
  brand_id                 INTEGER      NOT NULL REFERENCES brands (id) ON DELETE CASCADE,
  platform                 VARCHAR(20)  NOT NULL CHECK (platform IN ('facebook', 'instagram', 'linkedin', 'x')),
  account_id               VARCHAR(120) NOT NULL,
  account_name             VARCHAR(200) NOT NULL DEFAULT '',
  access_token_encrypted   TEXT         NOT NULL,
  refresh_token_encrypted  TEXT,
  token_expiry             TIMESTAMPTZ,
  needs_reconnect          BOOLEAN      NOT NULL DEFAULT FALSE,
  metadata                 JSONB        NOT NULL DEFAULT '{}'::jsonb,
  created_at               TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE (brand_id, platform, account_id)
);

-- Short-lived OAuth state (CSRF) + PKCE verifier. Consumed on callback.
CREATE TABLE IF NOT EXISTS oauth_states (
  id             SERIAL PRIMARY KEY,
  state          VARCHAR(128) NOT NULL UNIQUE,
  platform       VARCHAR(20)  NOT NULL,
  brand_id       INTEGER      NOT NULL REFERENCES brands (id) ON DELETE CASCADE,
  user_id        INTEGER      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  code_verifier  TEXT,
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- Publishing
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS publish_jobs (
  id                      SERIAL PRIMARY KEY,
  generated_content_id    INTEGER      NOT NULL REFERENCES generated_contents (id) ON DELETE CASCADE,
  platform_connection_id  INTEGER      REFERENCES platform_connections (id) ON DELETE SET NULL,
  scheduled_at            TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  next_attempt_at         TIMESTAMPTZ,
  status                  VARCHAR(20)  NOT NULL DEFAULT 'SCHEDULED'
                          CHECK (status IN ('SCHEDULED', 'PUBLISHING', 'PUBLISHED', 'FAILED', 'CANCELLED')),
  attempts                INTEGER      NOT NULL DEFAULT 0,
  max_attempts            INTEGER      NOT NULL DEFAULT 3,
  last_error              TEXT,
  locked_at               TIMESTAMPTZ,
  created_by              INTEGER      REFERENCES users (id) ON DELETE SET NULL,
  created_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_publish_jobs_due ON publish_jobs (status, next_attempt_at, scheduled_at);
-- Idempotency: at most one live (or successful) job per generated content.
CREATE UNIQUE INDEX IF NOT EXISTS uq_publish_jobs_active_content
  ON publish_jobs (generated_content_id) WHERE status IN ('SCHEDULED', 'PUBLISHING', 'PUBLISHED');

CREATE TABLE IF NOT EXISTS publish_results (
  id                    SERIAL PRIMARY KEY,
  publish_job_id        INTEGER      NOT NULL REFERENCES publish_jobs (id) ON DELETE CASCADE,
  generated_content_id  INTEGER      REFERENCES generated_contents (id) ON DELETE CASCADE,
  platform              VARCHAR(20),
  platform_post_id      VARCHAR(200),
  post_url              TEXT,
  status                VARCHAR(20)  NOT NULL CHECK (status IN ('SUCCESS', 'ERROR')),
  error_message         TEXT,
  raw_response          JSONB        NOT NULL DEFAULT '{}'::jsonb,
  created_at            TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_publish_results_job ON publish_results (publish_job_id);
-- Idempotency: a piece of content can only be successfully published once.
CREATE UNIQUE INDEX IF NOT EXISTS uq_publish_results_success
  ON publish_results (generated_content_id) WHERE status = 'SUCCESS';

-- Every publish attempt, OAuth connect/disconnect and review action.
CREATE TABLE IF NOT EXISTS audit_log (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER      REFERENCES users (id) ON DELETE SET NULL,
  action      VARCHAR(60)  NOT NULL,
  entity      VARCHAR(40)  NOT NULL,
  entity_id   INTEGER,
  payload     JSONB        NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_log_entity ON audit_log (entity, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_created ON audit_log (created_at DESC);
