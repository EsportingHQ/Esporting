-- Bulk import can now (a) mark teams as national teams (team name = country) and
-- (b) be used by an admin while a competition is already running, so squads can be added or fixed late.
DROP FUNCTION IF EXISTS public.bulk_import_teams(uuid, jsonb, uuid);

CREATE OR REPLACE FUNCTION public.bulk_import_teams(p_comp uuid, p_teams jsonb, p_game uuid DEFAULT NULL::uuid, p_national boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  t JSONB; pl JSONB; tname TEXT; ttag TEXT; tslug TEXT; tid UUID; pid UUID; tag TEXT; pname TEXT; gid UUID;
  st TEXT; org UUID;
  out JSONB := '[]'::jsonb;
  made_teams INT := 0; made_players INT := 0;
  game_ids UUID[];
BEGIN
  SELECT status, organiser_id INTO st, org FROM comp_instances WHERE id = p_comp AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Competition not found'; END IF;
  IF NOT (is_admin() OR org = auth.uid()) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF is_admin() THEN
    IF st IN ('completed', 'cancelled') THEN
      RAISE EXCEPTION 'This competition is finished, so teams cannot be imported';
    END IF;
  ELSIF st NOT IN ('draft', 'registration') THEN
    RAISE EXCEPTION 'Teams can only be imported while the competition is in draft or registration';
  END IF;
  IF jsonb_typeof(p_teams) <> 'array' THEN RAISE EXCEPTION 'Expected a list of teams'; END IF;
  IF jsonb_array_length(p_teams) = 0 THEN RAISE EXCEPTION 'No teams to import'; END IF;
  IF jsonb_array_length(p_teams) > 128 THEN RAISE EXCEPTION 'Import at most 128 teams at a time'; END IF;

  IF p_game IS NULL THEN
    SELECT array_agg(game_title_id) INTO game_ids FROM comp_game_titles WHERE comp_instance_id = p_comp;
  ELSE
    SELECT array_agg(game_title_id) INTO game_ids FROM comp_game_titles WHERE comp_instance_id = p_comp AND game_title_id = p_game;
    IF game_ids IS NULL THEN RAISE EXCEPTION 'That game is not part of this competition'; END IF;
  END IF;

  FOR t IN SELECT * FROM jsonb_array_elements(p_teams) LOOP
    tname := trim(t->>'name');
    IF coalesce(tname, '') = '' THEN CONTINUE; END IF;
    tslug := trim(both '-' from regexp_replace(lower(tname), '[^a-z0-9]+', '-', 'g'));
    IF tslug = '' THEN CONTINUE; END IF;
    ttag := nullif(upper(left(trim(coalesce(t->>'tag', '')), 8)), '');

    -- One team per name: Nigeria in MLBB and Nigeria in eFootball are the same team
    SELECT id INTO tid FROM teams WHERE slug = tslug AND deleted_at IS NULL LIMIT 1;
    IF tid IS NULL THEN
      INSERT INTO teams (name, slug, short_code, created_by, country)
      VALUES (tname, tslug, ttag, auth.uid(), CASE WHEN p_national THEN tname END) RETURNING id INTO tid;
      made_teams := made_teams + 1;
    ELSE
      IF ttag IS NOT NULL THEN
        UPDATE teams SET short_code = ttag WHERE id = tid AND short_code IS NULL;
      END IF;
      IF p_national THEN
        UPDATE teams SET country = tname WHERE id = tid AND country IS NULL;
      END IF;
    END IF;

    INSERT INTO comp_registrations (comp_instance_id, team_id, status, reviewed_at, reviewed_by)
    SELECT p_comp, tid, 'approved', now(), auth.uid()
    WHERE NOT EXISTS (SELECT 1 FROM comp_registrations WHERE comp_instance_id = p_comp AND team_id = tid);

    FOR pl IN SELECT * FROM jsonb_array_elements(coalesce(t->'players', '[]'::jsonb)) LOOP
      IF jsonb_typeof(pl) = 'object' THEN
        tag := trim(coalesce(pl->>'gamertag', ''));
        pname := nullif(trim(coalesce(pl->>'name', '')), '');
      ELSE
        tag := trim(both '"' from trim(pl::text));
        pname := NULL;
      END IF;
      IF tag = '' THEN CONTINUE; END IF;
      SELECT id INTO pid FROM players WHERE lower(gamertag) = lower(tag) AND deleted_at IS NULL LIMIT 1;
      IF pid IS NULL THEN
        INSERT INTO players (gamertag, real_name, country) VALUES (tag, pname, CASE WHEN p_national THEN tname END) RETURNING id INTO pid;
        made_players := made_players + 1;
      ELSIF pname IS NOT NULL THEN
        UPDATE players SET real_name = pname WHERE id = pid AND real_name IS NULL;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM team_rosters WHERE team_id = tid AND player_id = pid AND left_at IS NULL) THEN
        INSERT INTO team_rosters (team_id, player_id, role, joined_at) VALUES (tid, pid, 'player', now());
      END IF;
      FOREACH gid IN ARRAY coalesce(game_ids, '{}') LOOP
        IF NOT EXISTS (SELECT 1 FROM player_game_assignments
                        WHERE comp_instance_id = p_comp AND team_id = tid AND player_id = pid AND game_title_id = gid) THEN
          INSERT INTO player_game_assignments (comp_instance_id, team_id, player_id, game_title_id, assigned_by)
          VALUES (p_comp, tid, pid, gid, auth.uid());
        END IF;
      END LOOP;
    END LOOP;

    out := out || jsonb_build_object('team_id', tid, 'name', tname);
  END LOOP;

  RETURN jsonb_build_object('teams', out, 'new_teams', made_teams, 'new_players', made_players);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.bulk_import_teams(uuid, jsonb, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bulk_import_teams(uuid, jsonb, uuid, boolean) TO authenticated;
