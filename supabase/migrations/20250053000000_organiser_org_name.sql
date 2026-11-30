-- Approved organisers can edit their own organisation name (shown on their tournaments).
CREATE OR REPLACE FUNCTION public.update_my_org_name(p_name TEXT)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n TEXT := trim(coalesce(p_name, ''));
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM user_role_assignments ura JOIN roles r ON r.id = ura.role_id
     WHERE ura.user_id = auth.uid() AND r.name = 'organiser' AND ura.revoked_at IS NULL
  ) THEN RAISE EXCEPTION 'Only approved organisers can do this'; END IF;
  IF n = '' THEN RAISE EXCEPTION 'Enter your organisation name'; END IF;
  IF char_length(n) > 80 THEN RAISE EXCEPTION 'Keep the name under 80 characters'; END IF;
  INSERT INTO organiser_profiles (user_id, tier, org_name) VALUES (auth.uid(), 'community', n)
  ON CONFLICT (user_id) DO UPDATE SET org_name = EXCLUDED.org_name;
END;
$$;
REVOKE ALL ON FUNCTION public.update_my_org_name(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_org_name(TEXT) TO authenticated;
