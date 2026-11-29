-- Tournament registration, phase 1 (no payment).
-- A signed-in player submits their team and squad while a competition is in "registration".
-- The organiser approves or rejects. Approval puts the team and squad into the competition
-- exactly like a bulk import (so nobody appears on a roster before they are approved).
CREATE TABLE IF NOT EXISTS registration_requests (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  comp_instance_id UUID NOT NULL REFERENCES comp_instances(id),
  user_id          UUID NOT NULL REFERENCES auth.users(id),
  team_name        TEXT NOT NULL,
  team_tag         TEXT,
  game_title_ids   UUID[] NOT NULL,
  players          JSONB NOT NULL,           -- [{"gamertag":"Kori","name":"Kori Obi"}]
  contact          TEXT,                      -- phone or handle the organiser can reach the captain on
  team_exists      BOOLEAN NOT NULL DEFAULT false,
  status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
  review_note      TEXT,
  reviewed_by      UUID,
  reviewed_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_regreq_comp ON registration_requests(comp_instance_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS uq_regreq_pending ON registration_requests(comp_instance_id, user_id) WHERE status = 'pending';

ALTER TABLE registration_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own or organiser read registration requests" ON registration_requests FOR SELECT
  USING (user_id = auth.uid() OR is_admin() OR is_organiser_of(comp_instance_id));

CREATE OR REPLACE FUNCTION submit_registration(
  p_comp UUID, p_team_name TEXT, p_team_tag TEXT, p_games UUID[], p_players JSONB, p_contact TEXT DEFAULT NULL
) RETURNS UUID AS $$
DECLARE
  st TEXT; ckind TEXT; n INT; tname TEXT := trim(coalesce(p_team_name, '')); rid UUID; tslug TEXT; clean JSONB := '[]'::jsonb; pl JSONB; tag TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to register'; END IF;
  SELECT status, comp_instances.kind INTO st, ckind FROM comp_instances WHERE id = p_comp AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Competition not found'; END IF;
  IF ckind <> 'tournament' OR st <> 'registration' THEN RAISE EXCEPTION 'Registration is not open for this competition'; END IF;
  IF char_length(tname) < 2 OR char_length(tname) > 40 THEN RAISE EXCEPTION 'Team name must be 2 to 40 characters'; END IF;
  IF p_games IS NULL OR array_length(p_games, 1) IS NULL THEN RAISE EXCEPTION 'Pick at least one game'; END IF;
  SELECT count(*) INTO n FROM comp_game_titles WHERE comp_instance_id = p_comp AND game_title_id = ANY (p_games);
  IF n <> array_length(p_games, 1) THEN RAISE EXCEPTION 'One of the games is not part of this competition'; END IF;
  IF jsonb_typeof(p_players) <> 'array' THEN RAISE EXCEPTION 'Add your players'; END IF;
  FOR pl IN SELECT * FROM jsonb_array_elements(p_players) LOOP
    tag := trim(coalesce(pl->>'gamertag', ''));
    IF tag = '' THEN CONTINUE; END IF;
    IF char_length(tag) > 30 THEN RAISE EXCEPTION 'A gamertag is too long (max 30 characters)'; END IF;
    clean := clean || jsonb_build_object('gamertag', tag, 'name', nullif(left(trim(coalesce(pl->>'name', '')), 60), ''));
  END LOOP;
  IF jsonb_array_length(clean) < 1 THEN RAISE EXCEPTION 'Add at least one player'; END IF;
  IF jsonb_array_length(clean) > 20 THEN RAISE EXCEPTION 'At most 20 players per team'; END IF;
  IF EXISTS (SELECT 1 FROM registration_requests WHERE comp_instance_id = p_comp AND user_id = auth.uid() AND status = 'pending') THEN
    RAISE EXCEPTION 'You already have a pending registration for this competition';
  END IF;
  IF EXISTS (SELECT 1 FROM registration_requests WHERE comp_instance_id = p_comp AND status = 'pending' AND lower(team_name) = lower(tname)) THEN
    RAISE EXCEPTION 'A team with that name has already applied';
  END IF;

  tslug := trim(both '-' from regexp_replace(lower(tname), '[^a-z0-9]+', '-', 'g'));
  INSERT INTO registration_requests (comp_instance_id, user_id, team_name, team_tag, game_title_ids, players, contact, team_exists)
  VALUES (p_comp, auth.uid(), tname, nullif(upper(left(trim(coalesce(p_team_tag, '')), 8)), ''), p_games, clean,
          nullif(left(trim(coalesce(p_contact, '')), 80), ''),
          EXISTS (SELECT 1 FROM teams t WHERE t.slug = tslug AND t.deleted_at IS NULL))
  RETURNING id INTO rid;
  RETURN rid;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION submit_registration(UUID, TEXT, TEXT, UUID[], JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION submit_registration(UUID, TEXT, TEXT, UUID[], JSONB, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION review_registration(p_request UUID, p_approve BOOLEAN, p_note TEXT DEFAULT NULL)
RETURNS VOID AS $$
DECLARE r registration_requests%ROWTYPE; g UUID;
BEGIN
  SELECT * INTO r FROM registration_requests WHERE id = p_request FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found'; END IF;
  IF NOT (is_admin() OR is_organiser_of(r.comp_instance_id)) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF r.status <> 'pending' THEN RAISE EXCEPTION 'This request was already reviewed'; END IF;
  IF p_approve THEN
    FOREACH g IN ARRAY r.game_title_ids LOOP
      PERFORM bulk_import_teams(r.comp_instance_id,
        jsonb_build_array(jsonb_build_object('name', r.team_name, 'tag', r.team_tag, 'players', r.players)), g);
    END LOOP;
  END IF;
  UPDATE registration_requests
     SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
         review_note = nullif(trim(coalesce(p_note, '')), ''), reviewed_by = auth.uid(), reviewed_at = now()
   WHERE id = p_request;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION review_registration(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION review_registration(UUID, BOOLEAN, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION withdraw_registration(p_request UUID) RETURNS VOID AS $$
BEGIN
  UPDATE registration_requests SET status = 'withdrawn' WHERE id = p_request AND user_id = auth.uid() AND status = 'pending';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION withdraw_registration(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION withdraw_registration(UUID) TO authenticated;
