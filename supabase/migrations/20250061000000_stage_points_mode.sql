-- Per-stage points mode: per_game (every leg counts) or per_series (legs of a pair count once).
-- Applied to production via MCP as "stage_points_mode"; recompute_stage_standings replaced there.
ALTER TABLE comp_stages ADD COLUMN IF NOT EXISTS points_mode text NOT NULL DEFAULT 'per_game';
ALTER TABLE comp_stages DROP CONSTRAINT IF EXISTS comp_stages_points_mode_valid;
ALTER TABLE comp_stages ADD CONSTRAINT comp_stages_points_mode_valid CHECK (points_mode IN ('per_game','per_series'));
-- NOTE: full recompute_stage_standings body lives in the production database; see session transcript.
-- (Full recompute_stage_standings body, including per-series logic and the GSL ordering added in 20250063, lives in production; recreate from there.)
