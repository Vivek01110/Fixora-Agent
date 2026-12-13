CREATE TABLE IF NOT EXISTS case_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  fault_file_path text,
  fault_summary text NOT NULL,
  proposed_solution text NOT NULL,
  proposed_code text,
  unified_diff text,
  risk_assessment text,
  test_output text,
  tests_passed boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'proposed',
  pr_number integer,
  pr_url text,
  edited_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_case_proposals_case_created ON case_proposals (case_id, created_at DESC);
