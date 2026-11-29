-- 1. A new friendly has no reporter yet: the organiser assigns one (or reports it themselves) from My friendlies.
-- 2. Organisers can add a team that is not in the database yet (name, logo, roster) while creating a friendly.
CREATE OR REPLACE FUNCTION create_friendly(
  p_game UUID, p_home UUID, p_away UUID, p_at TIMESTAMPTZ, p_best_of INT DEFAULT 1, p_region TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  uid UUID := auth.uid();
  tier TEXT;
  hn TEXT; an TEXT; gname TEXT;
  series UUID; cid UUID; mid UUID; slug TEXT;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  SELECT op.tier INTO tier FROM organiser_profiles op WHERE op.user_id = uid;
  IF NOT (is_admin() OR tier IN ('community', 'business')) THEN
    RAISE EXCEPTION 'Friendlies are available to community and business organisers';
  END IF;
  IF p_home IS NULL OR p_away IS NULL OR p_home = p_away THEN RAISE EXCEPTION 'Pick two different teams'; END IF;
  IF p_at IS NULL THEN RAISE EXCEPTION 'Pick a date and time'; END IF;
  IF p_best_of IS NULL OR p_best_of < 1 OR p_best_of > 99 THEN RAISE EXCEPTION 'Best of must be between 1 and 99'; END IF;

  SELECT gt.name INTO gname FROM game_titles gt WHERE gt.id = p_game;
  IF gname IS NULL THEN RAISE EXCEPTION 'Game not found'; END IF;
  SELECT name INTO hn FROM teams WHERE id = p_home AND deleted_at IS NULL;
  SELECT name INTO an FROM teams WHERE id = p_away AND deleted_at IS NULL;
  IF hn IS NULL OR an IS NULL THEN RAISE EXCEPTION 'Team not found'; END IF;

  SELECT id INTO series FROM comp_series WHERE comp_series.slug = 'friendlies';
  slug := trim(both '-' from regexp_replace(lower(hn || ' vs ' || an || ' friendly'), '[^a-z0-9]+', '-', 'g')) || '-' || substr(md5(random()::text), 1, 6);

  INSERT INTO comp_instances (series_id, name, slug, format, status, kind, organiser_id, region, starts_at)
  VALUES (series, hn || ' vs ' || an || ' · Friendly', slug, 'league', 'ongoing', 'friendly', uid, nullif(trim(coalesce(p_region, '')), ''), p_at)
  RETURNING id INTO cid;

  INSERT INTO comp_game_titles (comp_instance_id, game_title_id) VALUES (cid, p_game);
  INSERT INTO comp_registrations (comp_instance_id, team_id, status, reviewed_at, reviewed_by)
  VALUES (cid, p_home, 'approved', now(), uid), (cid, p_away, 'approved', now(), uid);

  INSERT INTO player_game_assignments (comp_instance_id, team_id, player_id, game_title_id, assigned_by)
  SELECT DISTINCT cid, r.team_id, r.player_id, p_game, uid
    FROM team_rosters r WHERE r.team_id IN (p_home, p_away) AND r.left_at IS NULL;

  INSERT INTO matches (comp_instance_id, game_title_id, team_home_id, team_away_id, match_format, best_of, scheduled_at, status, assignment_mode)
  VALUES (cid, p_game, p_home, p_away, 'head_to_head', p_best_of, p_at, 'scheduled', 'assigned')
  RETURNING id INTO mid;

  RETURN jsonb_build_object('competition_id', cid, 'slug', slug, 'match_id', mid);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION create_friendly_team(p_name TEXT, p_tag TEXT, p_logo TEXT, p_players JSONB)
RETURNS JSONB AS $$
DECLARE
  uid UUID := auth.uid();
  tier TEXT;
  tname TEXT := trim(coalesce(p_name, ''));
  tslug TEXT; tid UUID; pl JSONB; tag TEXT; pname TEXT; pid UUID; made INT := 0;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  SELECT op.tier INTO tier FROM organiser_profiles op WHERE op.user_id = uid;
  IF NOT (is_admin() OR tier IN ('community', 'business')) THEN
    RAISE EXCEPTION 'Friendlies are available to community and business organisers';
  END IF;
  IF char_length(tname) < 2 OR char_length(tname) > 40 THEN RAISE EXCEPTION 'Team name must be 2 to 40 characters'; END IF;
  tslug := trim(both '-' from regexp_replace(lower(tname), '[^a-z0-9]+', '-', 'g'));
  IF tslug = '' THEN RAISE EXCEPTION 'Use letters or numbers in the team name'; END IF;
  IF EXISTS (SELECT 1 FROM teams WHERE slug = tslug AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'A team with that name already exists. Pick it from the list instead.';
  END IF;
  IF jsonb_typeof(p_players) <> 'array' THEN RAISE EXCEPTION 'Add the roster'; END IF;
  IF p_logo IS NOT NULL AND p_logo !~ '^https://' THEN RAISE EXCEPTION 'Invalid logo address'; END IF;

  INSERT INTO teams (name, slug, short_code, logo_url, created_by)
  VALUES (tname, tslug, nullif(upper(left(trim(coalesce(p_tag, '')), 8)), ''), p_logo, uid)
  RETURNING id INTO tid;

  FOR pl IN SELECT * FROM jsonb_array_elements(p_players) LOOP
    tag := trim(coalesce(pl->>'gamertag', ''));
    IF tag = '' THEN CONTINUE; END IF;
    pname := nullif(left(trim(coalesce(pl->>'name', '')), 60), '');
    SELECT id INTO pid FROM players WHERE lower(gamertag) = lower(tag) AND deleted_at IS NULL LIMIT 1;
    IF pid IS NULL THEN
      INSERT INTO players (gamertag, real_name) VALUES (left(tag, 30), pname) RETURNING id INTO pid;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM team_rosters WHERE team_id = tid AND player_id = pid AND left_at IS NULL) THEN
      INSERT INTO team_rosters (team_id, player_id, role, joined_at) VALUES (tid, pid, 'player', now());
      made := made + 1;
    END IF;
  END LOOP;
  IF made = 0 THEN RAISE EXCEPTION 'Add at least one player'; END IF;
  RETURN jsonb_build_object('id', tid, 'name', tname, 'players', made);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION create_friendly_team(TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION create_friendly_team(TEXT, TEXT, TEXT, JSONB) TO authenticated;
