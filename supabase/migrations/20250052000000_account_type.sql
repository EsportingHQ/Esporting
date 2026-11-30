-- Account type chosen at sign-up (gamer / team owner / fan / organiser). Locked once set.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS account_type TEXT
  CHECK (account_type IN ('gamer','team_owner','fan','organiser'));

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  base_username TEXT;
  final_username TEXT;
  counter INT := 0;
  target_role_id INT;
  invited_as TEXT;
  invited_by_id UUID;
  invite_comp_instance_id UUID;
  inviter_is_admin BOOLEAN := false;
  chosen_type TEXT;
BEGIN
  base_username := LOWER(REGEXP_REPLACE(SPLIT_PART(NEW.email, '@', 1), '[^a-z0-9]', '_', 'g'));
  final_username := base_username;
  WHILE EXISTS (SELECT 1 FROM public.profiles WHERE username = final_username) LOOP
    counter := counter + 1;
    final_username := base_username || '_' || counter;
  END LOOP;

  -- Public sign-ups choose a type; invited users (contributors/organisers) have none
  chosen_type := NEW.raw_user_meta_data->>'account_type';
  IF NEW.invited_at IS NOT NULL OR chosen_type NOT IN ('gamer','team_owner','fan','organiser') THEN
    chosen_type := NULL;
  END IF;

  INSERT INTO public.profiles (id, username, display_name, account_type)
  VALUES (NEW.id, final_username,
          COALESCE(NEW.raw_user_meta_data->>'display_name', SPLIT_PART(NEW.email, '@', 1)),
          chosen_type)
  ON CONFLICT (id) DO NOTHING;

  IF NEW.invited_at IS NOT NULL THEN
    invited_as := NEW.raw_user_meta_data->>'invited_as';
    BEGIN
      invited_by_id := (NEW.raw_user_meta_data->>'invited_by')::UUID;
    EXCEPTION WHEN OTHERS THEN invited_by_id := NULL;
    END;
    SELECT EXISTS (
      SELECT 1 FROM public.user_role_assignments ura JOIN public.roles r ON r.id = ura.role_id
      WHERE ura.user_id = invited_by_id AND r.name = 'super_admin' AND ura.revoked_at IS NULL
    ) INTO inviter_is_admin;

    IF inviter_is_admin AND invited_as = 'organiser' THEN
      SELECT id INTO target_role_id FROM public.roles WHERE name = 'organiser';
      IF target_role_id IS NOT NULL THEN
        INSERT INTO public.user_role_assignments (user_id, role_id, granted_by)
        VALUES (NEW.id, target_role_id, invited_by_id) ON CONFLICT DO NOTHING;
      END IF;
    ELSIF inviter_is_admin AND invited_as = 'contributor' THEN
      invite_comp_instance_id := (NEW.raw_user_meta_data->>'comp_instance_id')::UUID;
      SELECT id INTO target_role_id FROM public.roles WHERE name = 'contributor';
      IF target_role_id IS NOT NULL THEN
        INSERT INTO public.user_role_assignments (user_id, role_id, comp_instance_id, granted_by)
        VALUES (NEW.id, target_role_id, invite_comp_instance_id, invited_by_id) ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE LOG 'handle_new_user error: %', SQLERRM;
  RETURN NEW;
END;
$function$;

-- Locked: a signed-in user cannot change their own account type (only a super admin can)
CREATE OR REPLACE FUNCTION public.lock_account_type()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.account_type IS DISTINCT FROM OLD.account_type
     AND auth.uid() IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.user_role_assignments ura JOIN public.roles r ON r.id = ura.role_id
       WHERE ura.user_id = auth.uid() AND r.name = 'super_admin' AND ura.revoked_at IS NULL)
  THEN
    NEW.account_type := OLD.account_type;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_lock_account_type ON public.profiles;
CREATE TRIGGER trg_lock_account_type BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.lock_account_type();

-- Existing accounts that already applied to be organisers keep that label
UPDATE public.profiles p SET account_type = 'organiser'
WHERE account_type IS NULL AND EXISTS (SELECT 1 FROM public.organiser_applications a WHERE a.user_id = p.id);
