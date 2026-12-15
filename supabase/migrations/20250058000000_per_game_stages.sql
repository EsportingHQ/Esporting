-- One competition, several games, each with its own format (for example a championship with MLBB as a
-- league + knockout, eFootball as a knockout, and PUBG as a ranking).
--  * A stage tied to a game draws fixtures only from teams entered in that game (they have a roster for it).
--  * A knockout takes its qualifiers from the earlier stage of the SAME game.
--  * A competition with stages for more than one game has no single champion; it still completes
--    on its own once every game's matches are finished.

DO $patch$
DECLARE
  d text; d0 text;
BEGIN
  -- generate_fixtures
  d := pg_get_functiondef('public.generate_fixtures(uuid,uuid,integer,boolean)'::regprocedure);
  d0 := d;
  d := replace(d,
    E'SELECT array_agg(team_id ORDER BY random()) INTO teams\n    FROM comp_registrations WHERE comp_instance_id = p_comp AND status = ''approved'';',
    E'SELECT array_agg(cr.team_id ORDER BY random()) INTO teams\n    FROM comp_registrations cr WHERE cr.comp_instance_id = p_comp AND cr.status = ''approved''\n     AND (s.game_title_id IS NULL OR EXISTS (SELECT 1 FROM player_game_assignments pga\n           WHERE pga.comp_instance_id = p_comp AND pga.team_id = cr.team_id\n             AND pga.game_title_id = s.game_title_id AND pga.is_active));');
  IF d = d0 THEN RAISE EXCEPTION 'generate_fixtures: team selection text not found'; END IF;
  d0 := d;
  d := replace(d,
    E'manual := s.stage_type = ''group''\n',
    E'manual := s.stage_type = ''group'' AND s.game_title_id IS NULL\n');
  IF d = d0 THEN RAISE EXCEPTION 'generate_fixtures: manual groups text not found'; END IF;
  d0 := d;
  d := replace(d,
    E'AND stage_order < s.stage_order AND stage_type IN (''group'', ''league'')',
    E'AND stage_order < s.stage_order AND stage_type IN (''group'', ''league'')\n       AND (s.game_title_id IS NULL OR game_title_id IS NULL OR game_title_id = s.game_title_id)');
  IF d = d0 THEN RAISE EXCEPTION 'generate_fixtures: previous stage text not found'; END IF;
  EXECUTE d;

  -- competition_champion: none when several games have their own stages
  d := pg_get_functiondef('public.competition_champion(uuid)'::regprocedure);
  d0 := d;
  d := replace(d,
    E'  IF st IS NULL THEN RETURN NULL; END IF;',
    E'  IF st IS NULL THEN RETURN NULL; END IF;\n  IF (SELECT count(DISTINCT game_title_id) FROM comp_stages WHERE comp_instance_id = p_comp AND game_title_id IS NOT NULL) > 1 THEN\n    RETURN NULL;\n  END IF;');
  IF d = d0 THEN RAISE EXCEPTION 'competition_champion: text not found'; END IF;
  EXECUTE d;

  -- maybe_complete_competition: do not wait for a single champion when there are several games
  d := pg_get_functiondef('public.maybe_complete_competition(uuid)'::regprocedure);
  d0 := d;
  d := replace(d,
    E'     AND competition_champion(p_comp) IS NULL THEN',
    E'     AND competition_champion(p_comp) IS NULL\n     AND (SELECT count(DISTINCT game_title_id) FROM comp_stages WHERE comp_instance_id = p_comp AND game_title_id IS NOT NULL) <= 1 THEN');
  IF d = d0 THEN RAISE EXCEPTION 'maybe_complete_competition: text not found'; END IF;
  EXECUTE d;
END
$patch$;
