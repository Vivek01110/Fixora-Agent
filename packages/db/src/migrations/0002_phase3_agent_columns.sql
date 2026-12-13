-- Phase 3 columns for classification decision-change explanation and LLM usage metadata

ALTER TABLE classifications
  ADD COLUMN IF NOT EXISTS what_would_change text NOT NULL DEFAULT '';
