-- GSL groups: 4 teams per group. Opening matches (1v2, 3v4), winners match, elimination match, decider.
-- Winner of the winners match is 1st, winner of the decider is 2nd. Top two move on.
ALTER TABLE comp_stages DROP CONSTRAINT IF EXISTS comp_stages_type_valid;
ALTER TABLE comp_stages ADD CONSTRAINT comp_stages_type_valid CHECK (stage_type = ANY (ARRAY['league','group','gsl','knockout','double_elimination','ranking']));
ALTER TABLE matches DROP CONSTRAINT IF EXISTS matches_bracket_side_valid;
ALTER TABLE matches ADD CONSTRAINT matches_bracket_side_valid CHECK (bracket_side IS NULL OR bracket_side IN ('winners','losers','grand','gsl'));

CREATE OR REPLACE FUNCTION public._build_gsl_group(p_comp uuid, p_stage uuid, p_group uuid, p_game uuid, p_best_of integer, p_teams uuid[])
RETURNS integer LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE m1 uuid; m2 uuid; wm uuid; em uuid; dm uuid;
BEGIN
  m1 := _insert_bracket_match(p_comp, p_stage, p_game, p_teams[1], p_teams[2], p_best_of, 1, 1);
  m2 := _insert_bracket_match(p_comp, p_stage, p_game, p_teams[3], p_teams[4], p_best_of, 1, 2);
  wm := _insert_bracket_match(p_comp, p_stage, p_game, NULL, NULL, p_best_of, 2, 1);
  em := _insert_bracket_match(p_comp, p_stage, p_game, NULL, NULL, p_best_of, 2, 2);
  dm := _insert_bracket_match(p_comp, p_stage, p_game, NULL, NULL, p_best_of, 3, 1);
  UPDATE matches SET bracket_side = 'gsl', group_id = p_group,
         notes = CASE id WHEN m1 THEN 'Opening match' WHEN m2 THEN 'Opening match'
                         WHEN wm THEN 'Winners match' WHEN em THEN 'Elimination match' ELSE 'Decider' END
   WHERE id IN (m1, m2, wm, em, dm);
  PERFORM _route_bracket('w', m1, wm, 'home'); PERFORM _route_bracket('l', m1, em, 'home');
  PERFORM _route_bracket('w', m2, wm, 'away'); PERFORM _route_bracket('l', m2, em, 'away');
  PERFORM _route_bracket('l', wm, dm, 'home'); PERFORM _route_bracket('w', em, dm, 'away');
  RETURN 5;
END;
$$;

-- Final position of a team in a GSL group (1 = winners match winner, 2 = decider winner, 3/4 = out); 9 = not decided
CREATE OR REPLACE FUNCTION public._gsl_pos(p_stage uuid, p_group uuid, p_team uuid)
RETURNS integer LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT coalesce((
    SELECT CASE
      WHEN m.bracket_round = 2 AND m.bracket_slot = 1 AND m.winner_team_id = p_team THEN 1
      WHEN m.bracket_round = 3 AND m.winner_team_id = p_team THEN 2
      WHEN m.bracket_round = 3 AND m.winner_team_id <> p_team THEN 3
      WHEN m.bracket_round = 2 AND m.bracket_slot = 2 AND m.winner_team_id <> p_team THEN 4
    END
    FROM matches m
    WHERE m.stage_id = p_stage AND m.group_id IS NOT DISTINCT FROM p_group AND m.bracket_side = 'gsl'
      AND m.deleted_at IS NULL AND m.status IN ('completed', 'walkover') AND m.winner_team_id IS NOT NULL
      AND p_team IN (m.team_home_id, m.team_away_id)
      AND ((m.bracket_round = 2) OR (m.bracket_round = 3))
    ORDER BY CASE WHEN m.bracket_round = 2 AND m.bracket_slot = 1 AND m.winner_team_id = p_team THEN 0
                  WHEN m.bracket_round = 3 THEN 1 ELSE 2 END
    LIMIT 1), 9)
$$;

DO $patch$
DECLARE d text; d2 text;
BEGIN
  d := pg_get_functiondef('public.recompute_stage_standings(uuid,uuid)'::regprocedure);
  d2 := replace(d, 'ORDER BY a.wins * 3 + a.draws DESC, a.sf - a.sa DESC', 'ORDER BY _gsl_pos(p_stage, a.group_id, a.team), a.wins * 3 + a.draws DESC, a.sf - a.sa DESC');
  IF d2 = d THEN RAISE EXCEPTION 'standings patch failed'; END IF;
  EXECUTE d2;

  d := pg_get_functiondef('public.generate_fixtures(uuid,uuid,integer,boolean)'::regprocedure);
  d2 := replace(d, 'g := CASE WHEN s.stage_type = ''group'' THEN', 'g := CASE WHEN s.stage_type IN (''group'', ''gsl'') THEN');
  d2 := replace(d2, 'manual := s.stage_type = ''group''', 'manual := s.stage_type IN (''group'', ''gsl'')');
  d2 := replace(d2, 'IF s.stage_type = ''group'' THEN
      INSERT INTO comp_groups', 'IF s.stage_type IN (''group'', ''gsl'') THEN
      INSERT INTO comp_groups');
  d2 := replace(d2, '    arr := grp;
', '    IF s.stage_type = ''gsl'' THEN
      IF array_length(games, 1) > 1 THEN RAISE EXCEPTION ''A GSL stage needs one game. Set the stage to a single game.''; END IF;
      IF coalesce(array_length(grp, 1), 0) <> 4 THEN
        RAISE EXCEPTION ''GSL groups need exactly 4 teams. Group % has %.'', chr(64 + gi), coalesce(array_length(grp, 1), 0);
      END IF;
      made := made + _build_gsl_group(p_comp, p_stage, gid, games[1], s.best_of, grp);
      CONTINUE;
    END IF;

    arr := grp;
');
  d2 := replace(d2, 'stage_type IN (''group'', ''league'')', 'stage_type IN (''group'', ''gsl'', ''league'')');
  d2 := replace(d2, 'prev.stage_type = ''group''', 'prev.stage_type IN (''group'', ''gsl'')');
  IF d2 = d THEN RAISE EXCEPTION 'generate patch failed'; END IF;
  IF position('_build_gsl_group' IN d2) = 0 OR position('''gsl'', ''league''' IN d2) = 0 OR position('prev.stage_type IN' IN d2) = 0 THEN
    RAISE EXCEPTION 'generate patch incomplete';
  END IF;
  EXECUTE d2;
END
$patch$;
