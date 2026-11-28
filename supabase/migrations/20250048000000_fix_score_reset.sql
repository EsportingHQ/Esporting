-- Fix: the score row was rewritten on EVERY event but only goals / penalties / score_update were counted,
-- so own goals, half time, full time and cards reset the live score to 0 - 0.
-- Now: only scoring events touch the score; other events only refresh the games-won counters.
-- Own goals count for the opponent; in a series only the goals of that match (game) count.
CREATE OR REPLACE FUNCTION public.update_match_scores()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE
  v_match matches%ROWTYPE;
  v_home_score NUMERIC := 0;
  v_away_score NUMERIC := 0;
  v_home_maps INT := 0;
  v_away_maps INT := 0;
  v_breakdown JSONB := '{}';
BEGIN
  IF NEW.is_void = true THEN RETURN NEW; END IF;
  SELECT * INTO v_match FROM matches WHERE id = NEW.match_id;
  IF v_match.match_format = 'battle_royale' THEN RETURN NEW; END IF;

  SELECT COALESCE(SUM(CASE WHEN map_winner = 'home' THEN 1 ELSE 0 END), 0),
         COALESCE(SUM(CASE WHEN map_winner = 'away' THEN 1 ELSE 0 END), 0)
    INTO v_home_maps, v_away_maps
    FROM match_maps WHERE match_id = NEW.match_id AND status = 'completed';

  IF NEW.event_type IN ('goal', 'penalty_goal', 'own_goal') THEN
    SELECT
      COALESCE(SUM(CASE WHEN (event_type <> 'own_goal' AND team_id = v_match.team_home_id)
                          OR (event_type = 'own_goal' AND team_id = v_match.team_away_id) THEN COALESCE(value, 1) ELSE 0 END), 0),
      COALESCE(SUM(CASE WHEN (event_type <> 'own_goal' AND team_id = v_match.team_away_id)
                          OR (event_type = 'own_goal' AND team_id = v_match.team_home_id) THEN COALESCE(value, 1) ELSE 0 END), 0)
    INTO v_home_score, v_away_score
    FROM match_events
    WHERE match_id = NEW.match_id
      AND event_type IN ('goal', 'penalty_goal', 'own_goal')
      AND COALESCE(is_void, false) = false
      AND match_map_id IS NOT DISTINCT FROM NEW.match_map_id;
    v_breakdown := jsonb_build_object('home_goals', v_home_score, 'away_goals', v_away_score);
  ELSIF NEW.event_type = 'score_update' THEN
    v_home_score := COALESCE((NEW.meta->>'home_score')::NUMERIC, 0);
    v_away_score := COALESCE((NEW.meta->>'away_score')::NUMERIC, 0);
    v_breakdown := jsonb_build_object('home_score', v_home_score, 'away_score', v_away_score);
  ELSE
    -- any other event (half time, full time, cards, map end...) must never touch the score
    UPDATE match_scores SET home_maps_won = v_home_maps, away_maps_won = v_away_maps, updated_at = now()
     WHERE match_id = NEW.match_id;
    RETURN NEW;
  END IF;

  INSERT INTO match_scores (match_id, home_current_score, away_current_score, home_maps_won, away_maps_won, score_breakdown, last_event_id, updated_at)
  VALUES (NEW.match_id, v_home_score, v_away_score, v_home_maps, v_away_maps, v_breakdown, NEW.id, now())
  ON CONFLICT (match_id) DO UPDATE SET
    home_current_score = EXCLUDED.home_current_score,
    away_current_score = EXCLUDED.away_current_score,
    home_maps_won = EXCLUDED.home_maps_won,
    away_maps_won = EXCLUDED.away_maps_won,
    score_breakdown = EXCLUDED.score_breakdown,
    last_event_id = EXCLUDED.last_event_id,
    updated_at = EXCLUDED.updated_at;
  RETURN NEW;
END;
$function$;

-- Repair single-game football matches whose score was reset: recount from the goals actually logged.
WITH g AS (
  SELECT m.id AS match_id,
    COALESCE(SUM(CASE WHEN (e.event_type <> 'own_goal' AND e.team_id = m.team_home_id)
                        OR (e.event_type = 'own_goal' AND e.team_id = m.team_away_id) THEN COALESCE(e.value, 1) ELSE 0 END), 0) AS hs,
    COALESCE(SUM(CASE WHEN (e.event_type <> 'own_goal' AND e.team_id = m.team_away_id)
                        OR (e.event_type = 'own_goal' AND e.team_id = m.team_home_id) THEN COALESCE(e.value, 1) ELSE 0 END), 0) AS aw
  FROM matches m
  JOIN game_titles gt ON gt.id = m.game_title_id
  JOIN game_types ty ON ty.id = gt.game_type_id AND ty.slug = 'football'
  JOIN match_events e ON e.match_id = m.id AND e.event_type IN ('goal', 'penalty_goal', 'own_goal') AND COALESCE(e.is_void, false) = false
  WHERE m.best_of = 1 AND m.deleted_at IS NULL
  GROUP BY m.id
)
UPDATE match_scores s SET home_current_score = g.hs, away_current_score = g.aw, updated_at = now()
FROM g WHERE s.match_id = g.match_id AND (s.home_current_score <> g.hs OR s.away_current_score <> g.aw);

-- A completed single-game match whose winner was decided from a reset score gets its winner recomputed.
UPDATE matches m SET winner_team_id = CASE WHEN s.home_current_score > s.away_current_score THEN m.team_home_id
                                           WHEN s.away_current_score > s.home_current_score THEN m.team_away_id END
FROM match_scores s, game_titles gt, game_types ty
WHERE s.match_id = m.id AND gt.id = m.game_title_id AND ty.id = gt.game_type_id AND ty.slug = 'football'
  AND m.best_of = 1 AND m.status = 'completed' AND m.deleted_at IS NULL
  AND m.winner_team_id IS DISTINCT FROM CASE WHEN s.home_current_score > s.away_current_score THEN m.team_home_id
                                             WHEN s.away_current_score > s.home_current_score THEN m.team_away_id END;
