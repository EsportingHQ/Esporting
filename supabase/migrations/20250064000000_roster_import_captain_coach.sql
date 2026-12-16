-- Roster sheet import: captain and coach, same-named players from different countries stay separate,
-- and a team removed with "Delete all teams" can be imported again (its slug is still taken, so it is restored).
DO $patch$
DECLARE d text; d2 text;
BEGIN
  d := pg_get_functiondef('public.bulk_import_teams(uuid,jsonb,uuid,boolean)'::regprocedure);
  d2 := replace(d, 'game_ids UUID[];
BEGIN', 'game_ids UUID[]; cap TEXT; coach TEXT; made_coaches INT := 0;
BEGIN');
  d2 := replace(d2, 'SELECT id INTO tid FROM teams WHERE slug = tslug AND deleted_at IS NULL LIMIT 1;',
    'SELECT id INTO tid FROM teams WHERE slug = tslug ORDER BY (deleted_at IS NULL) DESC LIMIT 1;
    IF tid IS NOT NULL THEN UPDATE teams SET deleted_at = NULL WHERE id = tid AND deleted_at IS NOT NULL; END IF;');
  d2 := replace(d2, 'SELECT id INTO pid FROM players WHERE lower(gamertag) = lower(tag) AND deleted_at IS NULL LIMIT 1;',
    'SELECT id INTO pid FROM players WHERE lower(gamertag) = lower(tag) AND deleted_at IS NULL AND (NOT p_national OR country = tname) LIMIT 1;');
  d2 := replace(d2, '    out := out || jsonb_build_object(''team_id'', tid, ''name'', tname);',
'    cap := nullif(trim(coalesce(t->>''captain'', '''')), '''');
    IF cap IS NOT NULL THEN
      UPDATE team_rosters r SET role = ''captain'' FROM players p
       WHERE r.team_id = tid AND r.player_id = p.id AND r.left_at IS NULL AND p.deleted_at IS NULL
         AND lower(p.gamertag) = lower(cap) AND (NOT p_national OR p.country = tname);
    END IF;
    coach := nullif(trim(coalesce(t->>''coach'', '''')), '''');
    IF coach IS NOT NULL THEN
      SELECT id INTO pid FROM players WHERE lower(gamertag) = lower(coach) AND deleted_at IS NULL AND (NOT p_national OR country = tname) LIMIT 1;
      IF pid IS NULL THEN
        INSERT INTO players (gamertag, real_name, country) VALUES (coach, coach, CASE WHEN p_national THEN tname END) RETURNING id INTO pid;
        made_coaches := made_coaches + 1;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM team_rosters WHERE team_id = tid AND player_id = pid AND left_at IS NULL) THEN
        INSERT INTO team_rosters (team_id, player_id, role, joined_at) VALUES (tid, pid, ''coach'', now());
      END IF;
    END IF;

    out := out || jsonb_build_object(''team_id'', tid, ''name'', tname);');
  d2 := replace(d2, '''new_players'', made_players);', '''new_players'', made_players, ''new_coaches'', made_coaches);');
  IF d2 = d OR position('made_coaches' IN d2) = 0 OR position('ORDER BY (deleted_at IS NULL)' IN d2) = 0
     OR position('NOT p_national OR country = tname' IN d2) = 0 OR position('new_coaches' IN d2) = 0 THEN
    RAISE EXCEPTION 'bulk_import_teams patch failed';
  END IF;
  EXECUTE d2;
END
$patch$;
