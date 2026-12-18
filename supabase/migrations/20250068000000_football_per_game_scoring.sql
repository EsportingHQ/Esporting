-- Football group/league tables: in "per game" mode every game of a series is its own match
-- (win 3, draw 1, loss 0), so a best-of-2 is worth at most 6 points and counts as 2 played.
-- A forfeited series is not a match played and gives no points to either side; a team with nothing played ranks last.
-- This is the full current recompute_stage_standings (per game, per series and GSL aware).
CREATE OR REPLACE FUNCTION public.recompute_stage_standings(p_stage uuid, p_game uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_mode text; v_type text;
BEGIN
  IF p_stage IS NULL OR p_game IS NULL THEN RETURN; END IF;
  SELECT points_mode, stage_type INTO v_mode, v_type FROM comp_stages WHERE id = p_stage;
  DELETE FROM standings WHERE stage_id = p_stage AND game_title_id = p_game;
  INSERT INTO standings (stage_id, group_id, game_title_id, team_id, played, wins, draws, losses,
                         points, score_for, score_against, rank, meta)
  WITH football AS (
    SELECT (gt.slug IS NOT NULL AND ty.slug = 'football') AS is_football
      FROM game_titles gt LEFT JOIN game_types ty ON ty.id = gt.game_type_id WHERE gt.id = p_game
  ), res AS (
    SELECT m.id, m.group_id, m.team_home_id, m.team_away_id, m.winner_team_id, m.status, m.best_of,
           (m.status IN ('completed', 'walkover')) AS done,
           CASE WHEN (SELECT is_football FROM football) THEN
             CASE WHEN m.best_of > 1 THEN (SELECT coalesce(sum(mm.home_score), 0) FROM match_maps mm WHERE mm.match_id = m.id AND mm.status = 'completed')
                  ELSE coalesce(ms.home_current_score, 0) END
           ELSE coalesce(m.home_maps_won, 0) END AS hs,
           CASE WHEN (SELECT is_football FROM football) THEN
             CASE WHEN m.best_of > 1 THEN (SELECT coalesce(sum(mm.away_score), 0) FROM match_maps mm WHERE mm.match_id = m.id AND mm.status = 'completed')
                  ELSE coalesce(ms.away_current_score, 0) END
           ELSE coalesce(m.away_maps_won, 0) END AS aws,
           ((SELECT is_football FROM football) AND m.best_of > 1 AND v_mode IS DISTINCT FROM 'per_series'
             AND v_type IN ('group', 'league')) AS expand
      FROM matches m LEFT JOIN match_scores ms ON ms.match_id = m.id
     WHERE m.stage_id = p_stage AND m.game_title_id = p_game AND m.deleted_at IS NULL
       AND m.status <> 'cancelled' AND m.match_format = 'head_to_head'
  ), sides AS (
    SELECT id, group_id, team_home_id AS team, team_away_id AS opp, done, status, winner_team_id, hs AS sf, aws AS sa FROM res
    UNION ALL
    SELECT id, group_id, team_away_id, team_home_id, done, status, winner_team_id, aws, hs FROM res
  ), gres AS (
    SELECT id, group_id, team_home_id, team_away_id, winner_team_id, status, done, hs, aws FROM res WHERE NOT expand
    UNION ALL
    SELECT r.id, r.group_id, r.team_home_id, r.team_away_id,
           CASE mm.map_winner WHEN 'home' THEN r.team_home_id WHEN 'away' THEN r.team_away_id END,
           'completed', true, coalesce(mm.home_score, 0), coalesce(mm.away_score, 0)
      FROM res r JOIN match_maps mm ON mm.match_id = r.id AND mm.status = 'completed'
     WHERE r.expand AND r.status = 'completed'
    UNION ALL
    SELECT r.id, r.group_id, r.team_home_id, r.team_away_id, r.winner_team_id, 'walkover', true, 0, 0
      FROM res r, generate_series(1, greatest(r.best_of, 1)) g
     WHERE r.expand AND r.status = 'walkover'
  ), gsides AS (
    SELECT id, group_id, team_home_id AS team, team_away_id AS opp, done, status, winner_team_id, hs AS sf, aws AS sa FROM gres
    UNION ALL
    SELECT id, group_id, team_away_id, team_home_id, done, status, winner_team_id, aws, hs FROM gres
  ), game_agg AS (
    SELECT group_id, team,
           count(*) FILTER (WHERE done AND status <> 'walkover') AS played,
           count(*) FILTER (WHERE done AND status <> 'walkover' AND winner_team_id = team) AS wins,
           count(*) FILTER (WHERE done AND winner_team_id IS NULL AND status <> 'walkover') AS draws,
           count(*) FILTER (WHERE done AND status <> 'walkover' AND winner_team_id IS NOT NULL AND winner_team_id <> team) AS losses,
           coalesce(sum(sf) FILTER (WHERE done), 0) AS sf,
           coalesce(sum(sa) FILTER (WHERE done), 0) AS sa,
           count(*) FILTER (WHERE done AND status = 'walkover' AND winner_team_id = team) AS fw
      FROM gsides GROUP BY group_id, team
  ), series AS (
    SELECT group_id, team, opp,
           count(*) AS legs, count(*) FILTER (WHERE done) AS dn,
           coalesce(sum(sf) FILTER (WHERE done), 0) AS sf,
           coalesce(sum(sa) FILTER (WHERE done), 0) AS sa,
           (array_agg(winner_team_id) FILTER (WHERE status = 'walkover'))[1] AS wo_winner
      FROM sides GROUP BY group_id, team, opp
  ), series_res AS (
    SELECT group_id, team, sf, sa, (dn = legs) AS finished,
           CASE WHEN sf > sa THEN 1 WHEN sf < sa THEN -1
                WHEN wo_winner IS NOT NULL THEN CASE WHEN wo_winner = team THEN 1 ELSE -1 END
                ELSE 0 END AS r
      FROM series
  ), series_agg AS (
    SELECT group_id, team,
           count(*) FILTER (WHERE finished) AS played,
           count(*) FILTER (WHERE finished AND r = 1) AS wins,
           count(*) FILTER (WHERE finished AND r = 0) AS draws,
           count(*) FILTER (WHERE finished AND r = -1) AS losses,
           coalesce(sum(sf) FILTER (WHERE finished), 0) AS sf,
           coalesce(sum(sa) FILTER (WHERE finished), 0) AS sa,
           0::bigint AS fw
      FROM series_res GROUP BY group_id, team
  ), agg AS (
    SELECT * FROM game_agg WHERE v_mode IS DISTINCT FROM 'per_series'
    UNION ALL
    SELECT * FROM series_agg WHERE v_mode = 'per_series'
  )
  SELECT p_stage, a.group_id, p_game, a.team, a.played, a.wins, a.draws, a.losses,
         a.wins * 3 + a.draws, a.sf, a.sa,
         row_number() OVER (PARTITION BY a.group_id
                            ORDER BY _gsl_pos(p_stage, a.group_id, a.team), (a.played = 0), a.wins * 3 + a.draws DESC, a.sf - a.sa DESC, a.sf DESC, a.wins DESC, t.name),
         jsonb_build_object('metric', CASE WHEN (SELECT is_football FROM football) THEN 'goals' ELSE 'maps' END, 'points_mode', coalesce(v_mode,'per_game'))
    FROM agg a JOIN teams t ON t.id = a.team;
END;
$function$;
