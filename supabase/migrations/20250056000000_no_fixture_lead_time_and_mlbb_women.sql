-- 1) No minimum lead time for fixture times. Admins and organisers can set or change a kickoff
--    at any time, even minutes before the match.
CREATE OR REPLACE FUNCTION public.enforce_fixture_time_rule()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  RETURN NEW;
END;
$function$;

-- Auto-scheduling no longer skips the next 8 hours; it only avoids times already in the past.
CREATE OR REPLACE FUNCTION public.auto_schedule_stage(p_comp uuid, p_stage uuid, p_per_day integer DEFAULT 2, p_first_hour integer DEFAULT 16, p_gap_hours integer DEFAULT 2)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  c comp_instances%ROWTYPE;
  m RECORD;
  d DATE; slot INT := 0; ts TIMESTAMPTZ; end_ts TIMESTAMPTZ; made INT := 0; total INT; days_needed INT;
BEGIN
  PERFORM _can_run_fixtures(p_comp);
  IF NOT EXISTS (SELECT 1 FROM comp_stages WHERE id = p_stage AND comp_instance_id = p_comp) THEN
    RAISE EXCEPTION 'Stage not found';
  END IF;
  SELECT * INTO c FROM comp_instances WHERE id = p_comp;
  IF c.starts_at IS NULL OR c.ends_at IS NULL THEN
    RAISE EXCEPTION 'Set the competition start and end dates first';
  END IF;
  IF p_per_day < 1 OR p_per_day > 12 THEN RAISE EXCEPTION 'Matches per day must be between 1 and 12'; END IF;
  IF p_first_hour < 0 OR p_first_hour > 23 OR p_gap_hours < 1 THEN RAISE EXCEPTION 'Invalid match hours'; END IF;
  IF p_first_hour + (p_per_day - 1) * p_gap_hours > 23 THEN
    RAISE EXCEPTION 'Too many matches per day to fit between % and midnight', p_first_hour || ':00';
  END IF;
  SELECT count(*) INTO total FROM matches WHERE stage_id = p_stage AND deleted_at IS NULL AND status = 'scheduled';
  IF total = 0 THEN RAISE EXCEPTION 'No fixtures to schedule in this stage'; END IF;

  d := greatest((c.starts_at AT TIME ZONE 'Africa/Lagos')::date, (now() AT TIME ZONE 'Africa/Lagos')::date);
  end_ts := (((c.ends_at AT TIME ZONE 'Africa/Lagos')::date + 1)::timestamp) AT TIME ZONE 'Africa/Lagos';

  FOR m IN
    SELECT mt.id FROM matches mt LEFT JOIN comp_groups cg ON cg.id = mt.group_id
     WHERE mt.stage_id = p_stage AND mt.deleted_at IS NULL AND mt.status = 'scheduled'
     ORDER BY (substring(mt.notes FROM '\d+'))::int NULLS LAST, cg.name NULLS FIRST, mt.created_at
  LOOP
    LOOP
      ts := ((d::timestamp + make_interval(hours => p_first_hour + slot * p_gap_hours)) AT TIME ZONE 'Africa/Lagos');
      IF ts >= end_ts THEN
        days_needed := ceil(total::numeric / p_per_day);
        RAISE EXCEPTION 'The competition dates are too short. % fixtures at % per day needs % days.', total, p_per_day, days_needed;
      END IF;
      IF ts < now() + interval '5 minutes' THEN
        slot := slot + 1;
        IF slot >= p_per_day THEN d := d + 1; slot := 0; END IF;
        CONTINUE;
      END IF;
      EXIT;
    END LOOP;
    UPDATE matches SET scheduled_at = ts WHERE id = m.id;
    made := made + 1;
    slot := slot + 1;
    IF slot >= p_per_day THEN d := d + 1; slot := 0; END IF;
  END LOOP;
  RETURN made;
END;
$function$;

-- 2) MLBB Women: its own game title in the MLBB family.
ALTER TABLE public.game_titles ADD COLUMN IF NOT EXISTS parent_game_id uuid REFERENCES public.game_titles(id);

INSERT INTO public.game_titles (game_type_id, name, slug, short_code, cover_image_url, is_active, parent_game_id)
SELECT game_type_id, 'Mobile Legends: Bang Bang (Women)', 'mlbb-women', 'MLBBW', cover_image_url, true, id
  FROM public.game_titles
 WHERE name = 'Mobile Legends: Bang Bang'
   AND NOT EXISTS (SELECT 1 FROM public.game_titles WHERE slug = 'mlbb-women')
 LIMIT 1;

-- The Women title needs the same mode, map and scoring rule as MLBB so match rooms work.
INSERT INTO public.modes (game_title_id, name, slug, metric_type, unit_label, win_condition, is_active)
SELECT w.id, m.name, m.slug, m.metric_type, m.unit_label, m.win_condition, m.is_active
  FROM public.modes m
  JOIN public.game_titles o ON o.id = m.game_title_id AND o.name = 'Mobile Legends: Bang Bang'
  JOIN public.game_titles w ON w.slug = 'mlbb-women'
 WHERE NOT EXISTS (SELECT 1 FROM public.modes x WHERE x.game_title_id = w.id);

INSERT INTO public.maps (game_title_id, name, slug, image_url, is_active, is_approved)
SELECT w.id, m.name, m.slug, m.image_url, m.is_active, m.is_approved
  FROM public.maps m
  JOIN public.game_titles o ON o.id = m.game_title_id AND o.name = 'Mobile Legends: Bang Bang'
  JOIN public.game_titles w ON w.slug = 'mlbb-women'
 WHERE NOT EXISTS (SELECT 1 FROM public.maps x WHERE x.game_title_id = w.id);

INSERT INTO public.scoring_metrics (game_title_id, metric_type, unit_label, win_condition, allows_draw, notes)
SELECT w.id, s.metric_type, s.unit_label, s.win_condition, s.allows_draw, s.notes
  FROM public.scoring_metrics s
  JOIN public.game_titles o ON o.id = s.game_title_id AND o.name = 'Mobile Legends: Bang Bang'
  JOIN public.game_titles w ON w.slug = 'mlbb-women'
 WHERE NOT EXISTS (SELECT 1 FROM public.scoring_metrics x WHERE x.game_title_id = w.id);
