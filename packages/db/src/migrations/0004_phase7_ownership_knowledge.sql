ALTER TABLE cases
  ADD COLUMN IF NOT EXISTS duplicate_of_case_id uuid REFERENCES cases(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS duplicate_match_evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS closed_at timestamptz;

ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS blocker_reason text;

ALTER TABLE follow_ups
  ADD COLUMN IF NOT EXISTS follow_up_type text NOT NULL DEFAULT 'requester_update',
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS attempt_count integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS max_attempts integer NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS escalated_at timestamptz,
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_follow_ups_idempotency
  ON follow_ups (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  target_role text NOT NULL,
  notification_type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  idempotency_key text NOT NULL UNIQUE,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_case ON notifications (user_id, case_id);

CREATE TABLE IF NOT EXISTS simulation_state (
  id text PRIMARY KEY,
  offset_hours integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE knowledge_items
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'system',
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS is_approved boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS supersedes_id uuid REFERENCES knowledge_items(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS conflict_with_id uuid REFERENCES knowledge_items(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source_date timestamptz NOT NULL DEFAULT now();

ALTER TABLE knowledge_items
  ADD COLUMN IF NOT EXISTS search_vector tsvector
  GENERATED ALWAYS AS (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(content, ''))) STORED;

CREATE INDEX IF NOT EXISTS idx_knowledge_items_fts ON knowledge_items USING gin (search_vector);
CREATE INDEX IF NOT EXISTS idx_knowledge_items_status ON knowledge_items (status, is_approved, source_date DESC);
