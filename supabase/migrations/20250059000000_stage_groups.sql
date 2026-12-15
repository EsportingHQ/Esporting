-- Groups chosen by hand for a stage that belongs to one game (groups of any size, different per game).
-- Stages without a game keep using comp_registrations.manual_group as before.
CREATE TABLE IF NOT EXISTS public.stage_group_assignments (
  stage_id uuid NOT NULL REFERENCES public.comp_stages(id) ON DELETE CASCADE,
  team_id  uuid NOT NULL REFERENCES public.teams(id),
  grp      integer NOT NULL CHECK (grp BETWEEN 1 AND 26),
  PRIMARY KEY (stage_id, team_id)
);
ALTER TABLE public.stage_group_assignments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS stage_group_assignments_read ON public.stage_group_assignments;
CREATE POLICY stage_group_assignments_read ON public.stage_group_assignments FOR SELECT USING (true);

CREATE OR REPLACE FUNCTION public.set_stage_groups(p_comp uuid, p_stage uuid, p_assignments jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE r JSONB;
BEGIN
  PERFORM _can_run_fixtures(p_comp);
  IF NOT EXISTS (SELECT 1 FROM comp_stages WHERE id = p_stage AND comp_instance_id = p_comp) THEN
    RAISE EXCEPTION 'Stage not found';
  END IF;
  DELETE FROM stage_group_assignments WHERE stage_id = p_stage;
  FOR r IN SELECT * FROM jsonb_array_elements(coalesce(p_assignments, '[]'::jsonb)) LOOP
    IF coalesce((r->>'group')::int, 0) > 0
       AND EXISTS (SELECT 1 FROM comp_registrations WHERE comp_instance_id = p_comp AND status = 'approved' AND team_id = (r->>'team_id')::uuid) THEN
      INSERT INTO stage_group_assignments (stage_id, team_id, grp)
      VALUES (p_stage, (r->>'team_id')::uuid, (r->>'group')::int);
    END IF;
  END LOOP;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.set_stage_groups(uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_stage_groups(uuid, uuid, jsonb) TO authenticated;

-- One place that answers "which group did the organiser put this team in, for this stage?"
CREATE OR REPLACE FUNCTION public._stage_manual_groups(p_comp uuid, p_stage uuid)
RETURNS TABLE(team_id uuid, grp integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT a.team_id, a.grp FROM stage_group_assignments a
   WHERE a.stage_id = p_stage
     AND EXISTS (SELECT 1 FROM comp_stages s WHERE s.id = p_stage AND s.game_title_id IS NOT NULL)
  UNION ALL
  SELECT r.team_id, r.manual_group FROM comp_registrations r
   WHERE r.comp_instance_id = p_comp AND r.status = 'approved' AND r.manual_group IS NOT NULL
     AND EXISTS (SELECT 1 FROM comp_stages s WHERE s.id = p_stage AND s.game_title_id IS NULL);
$function$;
REVOKE EXECUTE ON FUNCTION public._stage_manual_groups(uuid, uuid) FROM PUBLIC, anon, authenticated;

DO $patch$
DECLARE
  d text; d0 text;
BEGIN
  d := pg_get_functiondef('public.generate_fixtures(uuid,uuid,integer,boolean)'::regprocedure);

  d0 := d;
  d := replace(d,
    E'manual := s.stage_type = ''group'' AND s.game_title_id IS NULL\n    AND NOT EXISTS (SELECT 1 FROM comp_registrations WHERE comp_instance_id = p_comp AND status = ''approved'' AND manual_group IS NULL);',
    E'manual := s.stage_type = ''group''\n    AND NOT EXISTS (SELECT 1 FROM unnest(teams) tt WHERE NOT EXISTS (SELECT 1 FROM _stage_manual_groups(p_comp, p_stage) mg WHERE mg.team_id = tt));');
  IF d = d0 THEN RAISE EXCEPTION 'manual flag text not found'; END IF;

  d0 := d;
  d := replace(d,
    E'SELECT max(manual_group) INTO g FROM comp_registrations WHERE comp_instance_id = p_comp AND status = ''approved'';',
    E'SELECT max(mg.grp) INTO g FROM _stage_manual_groups(p_comp, p_stage) mg WHERE mg.team_id = ANY (teams);');
  IF d = d0 THEN RAISE EXCEPTION 'max group text not found'; END IF;

  d0 := d;
  d := replace(d,
    E'IF (SELECT count(*) FROM comp_registrations WHERE comp_instance_id = p_comp AND status = ''approved'' AND manual_group = gi) < 2 THEN',
    E'IF (SELECT count(*) FROM _stage_manual_groups(p_comp, p_stage) mg WHERE mg.team_id = ANY (teams) AND mg.grp = gi) < 2 THEN');
  IF d = d0 THEN RAISE EXCEPTION 'group size text not found'; END IF;

  d0 := d;
  d := replace(d,
    E'SELECT array_agg(team_id ORDER BY random()) INTO grp\n        FROM comp_registrations WHERE comp_instance_id = p_comp AND status = ''approved'' AND manual_group = gi;',
    E'SELECT array_agg(mg.team_id ORDER BY random()) INTO grp\n        FROM _stage_manual_groups(p_comp, p_stage) mg WHERE mg.team_id = ANY (teams) AND mg.grp = gi;');
  IF d = d0 THEN RAISE EXCEPTION 'group members text not found'; END IF;

  EXECUTE d;
END
$patch$;
