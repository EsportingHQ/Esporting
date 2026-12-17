-- Soft-deleting a row directly is refused by row-level security (the new row is no longer visible to the SELECT policies),
-- so the admin delete goes through this function.
CREATE OR REPLACE FUNCTION public.admin_delete_competition(p_comp uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM comp_instances WHERE id = p_comp AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Competition not found';
  END IF;
  IF EXISTS (SELECT 1 FROM matches WHERE comp_instance_id = p_comp AND deleted_at IS NULL AND status = 'live') THEN
    RAISE EXCEPTION 'This competition has a live match. End it before deleting the competition.';
  END IF;
  UPDATE comp_instances SET deleted_at = now(), status = 'cancelled' WHERE id = p_comp;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_delete_competition(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_competition(uuid) TO authenticated;
