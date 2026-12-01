-- Organiser (company) name changes after sign-up need Esporting's approval, with a reason and proof.
CREATE TABLE IF NOT EXISTS public.name_change_requests (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  old_name     TEXT,
  new_name     TEXT NOT NULL,
  reason       TEXT NOT NULL,
  proof_text   TEXT,
  proof_path   TEXT,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  review_note  TEXT,
  reviewed_by  UUID,
  reviewed_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_name_change_one_pending ON public.name_change_requests(user_id) WHERE status = 'pending';
ALTER TABLE public.name_change_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own or admin read name changes" ON public.name_change_requests;
CREATE POLICY "own or admin read name changes" ON public.name_change_requests FOR SELECT
  USING (user_id = auth.uid() OR public.is_admin());

-- The old direct edit is replaced by the request flow
DROP FUNCTION IF EXISTS public.update_my_org_name(TEXT);

CREATE OR REPLACE FUNCTION public.request_name_change(p_new TEXT, p_reason TEXT, p_proof_text TEXT, p_proof_path TEXT)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n TEXT := trim(coalesce(p_new,'')); cur TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  IF NOT EXISTS (SELECT 1 FROM user_role_assignments ura JOIN roles r ON r.id = ura.role_id
                  WHERE ura.user_id = auth.uid() AND r.name = 'organiser' AND ura.revoked_at IS NULL)
  THEN RAISE EXCEPTION 'Only organisers can do this'; END IF;
  IF n = '' THEN RAISE EXCEPTION 'Enter the new name'; END IF;
  IF char_length(n) > 80 THEN RAISE EXCEPTION 'Keep the name under 80 characters'; END IF;
  IF coalesce(trim(p_reason),'') = '' THEN RAISE EXCEPTION 'Tell us why the name is changing'; END IF;
  IF coalesce(trim(p_proof_text),'') = '' AND p_proof_path IS NULL THEN
    RAISE EXCEPTION 'Add proof: a document or a link that shows the change';
  END IF;
  IF p_proof_path IS NOT NULL AND split_part(p_proof_path, '/', 1) <> auth.uid()::text THEN
    RAISE EXCEPTION 'Invalid proof file';
  END IF;
  SELECT coalesce(op.org_name, p.display_name) INTO cur
    FROM profiles p LEFT JOIN organiser_profiles op ON op.user_id = p.id WHERE p.id = auth.uid();
  IF lower(n) = lower(coalesce(cur,'')) THEN RAISE EXCEPTION 'That is already your name'; END IF;
  IF EXISTS (SELECT 1 FROM name_change_requests WHERE user_id = auth.uid() AND status = 'pending')
  THEN RAISE EXCEPTION 'You already have a name change waiting for review'; END IF;
  INSERT INTO name_change_requests (user_id, old_name, new_name, reason, proof_text, proof_path)
  VALUES (auth.uid(), cur, n, trim(p_reason), nullif(trim(coalesce(p_proof_text,'')),''), p_proof_path);
END; $$;

CREATE OR REPLACE FUNCTION public.list_name_change_requests()
RETURNS TABLE (id UUID, user_id UUID, old_name TEXT, new_name TEXT, reason TEXT, proof_text TEXT, proof_path TEXT,
               status TEXT, review_note TEXT, created_at TIMESTAMPTZ)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  RETURN QUERY SELECT r.id, r.user_id, r.old_name, r.new_name, r.reason, r.proof_text, r.proof_path,
                      r.status, r.review_note, r.created_at
    FROM name_change_requests r ORDER BY (r.status = 'pending') DESC, r.created_at DESC;
END; $$;

CREATE OR REPLACE FUNCTION public.review_name_change(p_id UUID, p_approve BOOLEAN, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r name_change_requests%ROWTYPE;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  SELECT * INTO r FROM name_change_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found'; END IF;
  IF r.status <> 'pending' THEN RAISE EXCEPTION 'Already reviewed'; END IF;
  UPDATE name_change_requests SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
         review_note = p_note, reviewed_by = auth.uid(), reviewed_at = now() WHERE id = p_id;
  IF p_approve THEN
    UPDATE profiles SET display_name = r.new_name WHERE id = r.user_id;
    UPDATE organiser_profiles SET org_name = r.new_name WHERE user_id = r.user_id;
  END IF;
END; $$;

REVOKE ALL ON FUNCTION public.request_name_change(TEXT,TEXT,TEXT,TEXT), public.list_name_change_requests(),
  public.review_name_change(UUID,BOOLEAN,TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_name_change(TEXT,TEXT,TEXT,TEXT), public.list_name_change_requests(),
  public.review_name_change(UUID,BOOLEAN,TEXT) TO authenticated;

-- Organisers cannot rename themselves by updating their profile directly
CREATE OR REPLACE FUNCTION public.lock_organiser_name()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.display_name IS DISTINCT FROM OLD.display_name
     AND auth.uid() IS NOT NULL AND auth.uid() = OLD.id
     AND EXISTS (SELECT 1 FROM user_role_assignments ura JOIN roles r ON r.id = ura.role_id
                  WHERE ura.user_id = OLD.id AND r.name = 'organiser' AND ura.revoked_at IS NULL)
     AND NOT is_admin()
  THEN NEW.display_name := OLD.display_name; END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS trg_lock_organiser_name ON public.profiles;
CREATE TRIGGER trg_lock_organiser_name BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.lock_organiser_name();

-- Private bucket for proof documents (images or PDF, 5 MB). Only the owner and admins can read them.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('name-proofs', 'name-proofs', false, 5242880, ARRAY['image/png','image/jpeg','image/webp','application/pdf'])
ON CONFLICT (id) DO NOTHING;
DROP POLICY IF EXISTS "name-proofs upload own folder" ON storage.objects;
CREATE POLICY "name-proofs upload own folder" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'name-proofs' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "name-proofs read own or admin" ON storage.objects;
CREATE POLICY "name-proofs read own or admin" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'name-proofs' AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin()));
