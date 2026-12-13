-- Phase 6: Structured PRD diffs, stakeholder conflicts, and ticket approval links

ALTER TABLE prd_versions
  ADD COLUMN IF NOT EXISTS structured_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS diff_summary text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS diff_json jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS acceptance_criteria jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS approval_id uuid REFERENCES approvals(id) ON DELETE RESTRICT;

CREATE TABLE IF NOT EXISTS case_conflicts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  topic text NOT NULL,
  stakeholder_a_name text NOT NULL,
  stakeholder_a_role text NOT NULL,
  statement_a text NOT NULL,
  recorded_a_at text NOT NULL,
  stakeholder_b_name text NOT NULL,
  stakeholder_b_role text NOT NULL,
  statement_b text NOT NULL,
  recorded_b_at text NOT NULL,
  decision_owner_role text NOT NULL DEFAULT 'approver',
  status text NOT NULL DEFAULT 'open',
  resolution_outcome text,
  resolved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_case_conflicts_case_status ON case_conflicts(case_id, status);
