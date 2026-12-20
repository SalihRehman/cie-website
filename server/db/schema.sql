-- ============================================================================
-- CIE website demo schema (PostgreSQL 13+)
-- Re-runnable: drops and recreates the demo tables.
-- ============================================================================

DROP TABLE IF EXISTS pipeline_events CASCADE;
DROP TABLE IF EXISTS generated_contents CASCADE;
DROP TABLE IF EXISTS source_items CASCADE;

-- Extracted content from monitored RSS/HTML sources (CIE: SourceItem).
-- category / relevance_score hold the simulated ClassificationResult and
-- RelevanceDecision so the demo can show them without extra tables.
CREATE TABLE source_items (
  id               SERIAL PRIMARY KEY,
  title            VARCHAR(300) NOT NULL,
  url              TEXT         NOT NULL,
  source_name      VARCHAR(120) NOT NULL DEFAULT 'RSS Feed',
  content          TEXT         NOT NULL,
  status           VARCHAR(20)  NOT NULL DEFAULT 'NEW'
                   CHECK (status IN ('NEW', 'CLASSIFIED', 'GENERATED', 'APPROVED')),
  category         VARCHAR(80),
  relevance_score  NUMERIC(4, 2) CHECK (relevance_score BETWEEN 0 AND 1),
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- AI drafts per platform (CIE: GeneratedContent / ContentPlatformVariant)
-- with the simulated QualityCheck result.
CREATE TABLE generated_contents (
  id               SERIAL PRIMARY KEY,
  source_item_id   INTEGER      NOT NULL REFERENCES source_items (id) ON DELETE CASCADE,
  platform         VARCHAR(20)  NOT NULL
                   CHECK (platform IN ('linkedin', 'x', 'facebook', 'instagram')),
  body             TEXT         NOT NULL,
  status           VARCHAR(20)  NOT NULL DEFAULT 'DRAFT'
                   CHECK (status IN ('DRAFT', 'NEEDS_REVIEW', 'APPROVED', 'SCHEDULED', 'PUBLISHED', 'FAILED')),
  qc_score         NUMERIC(4, 2) CHECK (qc_score BETWEEN 0 AND 1),
  qc_passed        BOOLEAN,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Audit trail shown in the live event feed.
CREATE TABLE pipeline_events (
  id               SERIAL PRIMARY KEY,
  source_item_id   INTEGER      REFERENCES source_items (id) ON DELETE CASCADE,
  event_type       VARCHAR(40)  NOT NULL,
  payload          JSONB        NOT NULL DEFAULT '{}'::jsonb,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_source_items_status       ON source_items (status);
CREATE INDEX idx_source_items_created_at   ON source_items (created_at DESC);
CREATE INDEX idx_generated_contents_item   ON generated_contents (source_item_id);
CREATE INDEX idx_generated_contents_status ON generated_contents (status);
CREATE INDEX idx_pipeline_events_created   ON pipeline_events (created_at DESC, id DESC);
CREATE INDEX idx_pipeline_events_item      ON pipeline_events (source_item_id);
