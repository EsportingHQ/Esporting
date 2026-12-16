-- Double elimination: winners bracket, losers bracket, grand final (+ reset if the losers-side team wins it).
ALTER TABLE matches ADD COLUMN IF NOT EXISTS bracket_side text;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS loser_next_match_id uuid REFERENCES matches(id) ON DELETE SET NULL;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS loser_next_side text;
ALTER TABLE matches DROP CONSTRAINT IF EXISTS matches_bracket_side_valid;
ALTER TABLE matches ADD CONSTRAINT matches_bracket_side_valid CHECK (bracket_side IS NULL OR bracket_side IN ('winners','losers','grand'));
ALTER TABLE matches DROP CONSTRAINT IF EXISTS matches_loser_next_side_valid;
ALTER TABLE matches ADD CONSTRAINT matches_loser_next_side_valid CHECK (loser_next_side IS NULL OR loser_next_side IN ('home','away'));

ALTER TABLE comp_stages DROP CONSTRAINT IF EXISTS comp_stages_type_valid;
ALTER TABLE comp_stages ADD CONSTRAINT comp_stages_type_valid CHECK (stage_type = ANY (ARRAY['league','group','knockout','double_elimination','ranking']));
ALTER TABLE comp_instances DROP CONSTRAINT IF EXISTS comp_instances_format_valid;
ALTER TABLE comp_instances ADD CONSTRAINT comp_instances_format_valid CHECK (format = ANY (ARRAY['league','knockout','double_elimination','group+knockout','ranking']));

CREATE OR REPLACE FUNCTION public._route_bracket(p_kind text, p_id uuid, p_target uuid, p_side text)
RETURNS void LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF p_kind = 'w' THEN
    UPDATE matches SET next_match_id = p_target, next_side = p_side WHERE id = p_id;
  ELSIF p_kind = 'l' THEN
    UPDATE matches SET loser_next_match_id = p_target, loser_next_side = p_side WHERE id = p_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public._build_double_bracket(p_comp uuid, p_stage uuid, p_game uuid, p_best_of integer, p_teams uuid[], p_seeded boolean DEFAULT false)
RETURNS integer LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE
  n INT := array_length(p_teams, 1);
  size INT := 1; k INT := 0; made INT; t INT; i INT; idx INT; cnt INT; w INT;
  sv_id UUID[] := '{}'; sv_kind TEXT[] := '{}';
  a_id UUID[]; a_kind TEXT[]; b_id UUID[]; b_kind TEXT[];
  n_id UUID[]; n_kind TEXT[];
  x UUID; mid UUID; gf UUID; wbfinal UUID;
  sa_id UUID; sa_kind TEXT; sb_id UUID; sb_kind TEXT;
BEGIN
  IF n < 3 THEN RAISE EXCEPTION 'A double elimination bracket needs at least 3 teams.'; END IF;
  WHILE size < n LOOP size := size * 2; k := k + 1; END LOOP;

  made := _build_bracket(p_comp, p_stage, p_game, p_best_of, p_teams, p_seeded);
  UPDATE matches SET bracket_side = 'winners', notes = 'Winners round ' || bracket_round
   WHERE stage_id = p_stage AND deleted_at IS NULL AND bracket_round IS NOT NULL;

  -- losers of winners round 1 (byes produce no loser)
  a_id := '{}'; a_kind := '{}';
  FOR i IN 1..(size / 2) LOOP
    SELECT id INTO x FROM matches WHERE stage_id = p_stage AND deleted_at IS NULL
       AND bracket_side = 'winners' AND bracket_round = 1 AND bracket_slot = i;
    a_id := array_append(a_id, x);
    a_kind := array_append(a_kind, (CASE WHEN x IS NULL THEN NULL ELSE 'l' END)::text);
  END LOOP;

  FOR t IN 1..(2 * (k - 1)) LOOP
    IF t = 1 THEN
      sv_id := a_id; sv_kind := a_kind;
      b_id := NULL; b_kind := NULL;
    ELSIF t % 2 = 0 THEN
      w := t / 2 + 1;
      b_id := '{}'; b_kind := '{}';
      FOR i IN 1..(size / (2 ^ w)::int) LOOP
        IF (t / 2) % 2 = 1 THEN
          SELECT id INTO x FROM matches WHERE stage_id = p_stage AND deleted_at IS NULL AND bracket_side = 'winners'
             AND bracket_round = w AND bracket_slot = (size / (2 ^ w)::int) - i + 1;
        ELSE
          SELECT id INTO x FROM matches WHERE stage_id = p_stage AND deleted_at IS NULL AND bracket_side = 'winners'
             AND bracket_round = w AND bracket_slot = i;
        END IF;
        b_id := array_append(b_id, x); b_kind := array_append(b_kind, 'l'::text);
      END LOOP;
    END IF;

    n_id := '{}'; n_kind := '{}'; idx := 0;
    cnt := CASE WHEN t % 2 = 1 THEN array_length(sv_id, 1) / 2 ELSE array_length(sv_id, 1) END;
    FOR i IN 1..cnt LOOP
      IF t % 2 = 1 THEN
        sa_id := sv_id[2 * i - 1]; sa_kind := sv_kind[2 * i - 1];
        sb_id := sv_id[2 * i];     sb_kind := sv_kind[2 * i];
      ELSE
        sa_id := sv_id[i]; sa_kind := sv_kind[i];
        sb_id := b_id[i];  sb_kind := b_kind[i];
      END IF;
      IF sa_kind IS NOT NULL AND sb_kind IS NOT NULL THEN
        idx := idx + 1;
        mid := _insert_bracket_match(p_comp, p_stage, p_game, NULL, NULL, p_best_of, t, idx);
        UPDATE matches SET bracket_side = 'losers', notes = 'Losers round ' || t WHERE id = mid;
        PERFORM _route_bracket(sa_kind, sa_id, mid, 'home');
        PERFORM _route_bracket(sb_kind, sb_id, mid, 'away');
        n_id := array_append(n_id, mid); n_kind := array_append(n_kind, 'w'::text);
        made := made + 1;
      ELSIF sa_kind IS NOT NULL THEN
        n_id := array_append(n_id, sa_id); n_kind := array_append(n_kind, sa_kind);
      ELSIF sb_kind IS NOT NULL THEN
        n_id := array_append(n_id, sb_id); n_kind := array_append(n_kind, sb_kind);
      ELSE
        n_id := array_append(n_id, NULL::uuid); n_kind := array_append(n_kind, NULL::text);
      END IF;
    END LOOP;
    sv_id := n_id; sv_kind := n_kind;
  END LOOP;

  IF array_length(sv_id, 1) <> 1 OR sv_kind[1] IS NULL THEN
    RAISE EXCEPTION 'Could not build the losers bracket';
  END IF;

  gf := _insert_bracket_match(p_comp, p_stage, p_game, NULL, NULL, p_best_of, 1, 1);
  UPDATE matches SET bracket_side = 'grand', notes = 'Grand final' WHERE id = gf;
  SELECT id INTO wbfinal FROM matches WHERE stage_id = p_stage AND deleted_at IS NULL
     AND bracket_side = 'winners' AND bracket_round = k AND bracket_slot = 1;
  PERFORM _route_bracket('w', wbfinal, gf, 'home');
  PERFORM _route_bracket(sv_kind[1], sv_id[1], gf, 'away');
  RETURN made + 1;
END;
$$;

CREATE OR REPLACE FUNCTION public._build_any_bracket(p_type text, p_comp uuid, p_stage uuid, p_game uuid, p_best_of integer, p_teams uuid[], p_seeded boolean DEFAULT false)
RETURNS integer LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF p_type = 'double_elimination' THEN
    RETURN _build_double_bracket(p_comp, p_stage, p_game, p_best_of, p_teams, p_seeded);
  END IF;
  RETURN _build_bracket(p_comp, p_stage, p_game, p_best_of, p_teams, p_seeded);
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_advance_bracket()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE loser UUID; rid UUID;
BEGIN
  IF NEW.status IN ('completed', 'walkover') AND NEW.winner_team_id IS NOT NULL THEN
    IF NEW.next_match_id IS NOT NULL THEN
      IF NEW.next_side = 'home' THEN
        UPDATE matches SET team_home_id = NEW.winner_team_id WHERE id = NEW.next_match_id AND status IN ('scheduled', 'delayed');
      ELSE
        UPDATE matches SET team_away_id = NEW.winner_team_id WHERE id = NEW.next_match_id AND status IN ('scheduled', 'delayed');
      END IF;
    END IF;
    IF NEW.loser_next_match_id IS NOT NULL THEN
      loser := CASE WHEN NEW.winner_team_id = NEW.team_home_id THEN NEW.team_away_id ELSE NEW.team_home_id END;
      IF loser IS NOT NULL THEN
        IF NEW.loser_next_side = 'home' THEN
          UPDATE matches SET team_home_id = loser WHERE id = NEW.loser_next_match_id AND status IN ('scheduled', 'delayed');
        ELSE
          UPDATE matches SET team_away_id = loser WHERE id = NEW.loser_next_match_id AND status IN ('scheduled', 'delayed');
        END IF;
      END IF;
    END IF;
    IF NEW.bracket_side = 'grand' AND NEW.bracket_round = 1 THEN
      IF NEW.winner_team_id = NEW.team_away_id THEN
        IF NOT EXISTS (SELECT 1 FROM matches WHERE stage_id = NEW.stage_id AND bracket_side = 'grand'
                        AND bracket_round = 2 AND deleted_at IS NULL) THEN
          rid := _insert_bracket_match(NEW.comp_instance_id, NEW.stage_id, NEW.game_title_id,
                   NEW.team_home_id, NEW.team_away_id, NEW.best_of, 2, 1);
          UPDATE matches SET bracket_side = 'grand', notes = 'Grand final reset' WHERE id = rid;
        END IF;
      ELSE
        UPDATE matches SET deleted_at = now() WHERE stage_id = NEW.stage_id AND bracket_side = 'grand'
           AND bracket_round = 2 AND deleted_at IS NULL AND status IN ('scheduled', 'delayed');
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DO $patch$
DECLARE d text; d2 text;
BEGIN
  -- competition_champion
  d := pg_get_functiondef('public.competition_champion(uuid)'::regprocedure);
  d2 := replace(d, 'IF stype = ''knockout'' THEN',
    'IF stype = ''double_elimination'' THEN
    SELECT m.winner_team_id INTO w FROM matches m
     WHERE m.stage_id = st AND m.deleted_at IS NULL AND m.bracket_side = ''grand''
       AND m.status IN (''completed'', ''walkover'')
       AND m.bracket_round = (SELECT max(g.bracket_round) FROM matches g WHERE g.stage_id = st AND g.deleted_at IS NULL AND g.bracket_side = ''grand'')
     LIMIT 1;
    RETURN w;
  END IF;

  IF stype = ''knockout'' THEN');
  IF d2 = d THEN RAISE EXCEPTION 'champion patch failed'; END IF;
  EXECUTE d2;

  -- maybe_complete_competition
  d := pg_get_functiondef('public.maybe_complete_competition(uuid)'::regprocedure);
  d2 := replace(d, 'stage_type = ''knockout''', 'stage_type IN (''knockout'', ''double_elimination'')');
  IF d2 = d THEN RAISE EXCEPTION 'complete patch failed'; END IF;
  EXECUTE d2;

  -- clear_stage_fixtures
  d := pg_get_functiondef('public.clear_stage_fixtures(uuid,uuid)'::regprocedure);
  d2 := replace(d, 'SET next_match_id = NULL WHERE', 'SET next_match_id = NULL, loser_next_match_id = NULL WHERE');
  IF d2 = d THEN RAISE EXCEPTION 'clear patch failed'; END IF;
  EXECUTE d2;

  -- generate_fixtures
  d := pg_get_functiondef('public.generate_fixtures(uuid,uuid,integer,boolean)'::regprocedure);
  d2 := replace(d, 'IF s.stage_type = ''knockout'' THEN', 'IF s.stage_type IN (''knockout'', ''double_elimination'') THEN');
  d2 := replace(d2, 'RETURN _build_bracket(p_comp, p_stage, game, s.best_of, ', 'RETURN _build_any_bracket(s.stage_type, p_comp, p_stage, game, s.best_of, ');
  IF d2 = d THEN RAISE EXCEPTION 'generate patch failed'; END IF;
  EXECUTE d2;

  -- set_bracket_team
  d := pg_get_functiondef('public.set_bracket_team(uuid,text,uuid)'::regprocedure);
  d2 := replace(d, 'f.next_match_id = m.id AND f.next_side = p_side AND f.deleted_at IS NULL',
                   '((f.next_match_id = m.id AND f.next_side = p_side) OR (f.loser_next_match_id = m.id AND f.loser_next_side = p_side)) AND f.deleted_at IS NULL');
  d2 := replace(d2, 'WHERE o.stage_id = m.stage_id AND o.deleted_at IS NULL',
                    'WHERE o.stage_id = m.stage_id AND o.deleted_at IS NULL AND coalesce(o.bracket_side, ''winners'') = ''winners''');
  IF d2 = d THEN RAISE EXCEPTION 'set_bracket_team patch failed'; END IF;
  EXECUTE d2;
END
$patch$;
