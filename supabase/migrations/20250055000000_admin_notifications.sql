-- Tell the central admins straight away when something needs them:
-- a new sign-up, an organiser application, a tier upgrade request or a name-change request.
-- The database calls the notify-admins edge function, which emails the admins.
-- The shared secret lives in Vault (name: notify_admins_secret), never in this file.

CREATE OR REPLACE FUNCTION public.notify_admins(p_event text, p_payload jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
DECLARE
  v_secret text;
BEGIN
  SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'notify_admins_secret' LIMIT 1;
  IF v_secret IS NULL THEN
    RETURN; -- not set up yet: stay silent, never block the sign-up
  END IF;
  PERFORM net.http_post(
    url := 'https://wrwwcizwhudfcfritcvb.supabase.co/functions/v1/notify-admins',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', v_secret),
    body := jsonb_build_object('event', p_event, 'payload', p_payload)
  );
EXCEPTION WHEN OTHERS THEN
  RETURN; -- a failed alert must never break the action that caused it
END;
$$;
REVOKE ALL ON FUNCTION public.notify_admins(text, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.trg_notify_new_profile() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.notify_admins('new_user', jsonb_build_object(
    'user_id', NEW.id, 'name', NEW.display_name, 'account_type', NEW.account_type));
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_notify_organiser_application() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.notify_admins('organiser_application', jsonb_build_object(
    'user_id', NEW.user_id, 'org_name', NEW.org_name, 'games', NEW.games, 'experience', NEW.experience, 'links', NEW.links));
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_notify_tier_request() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.notify_admins('tier_upgrade', jsonb_build_object(
    'user_id', NEW.user_id, 'org_name', NEW.org_name, 'requested_tier', NEW.requested_tier, 'registration_no', NEW.registration_no));
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_notify_name_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.notify_admins('name_change', jsonb_build_object(
    'user_id', NEW.user_id, 'old_name', NEW.old_name, 'new_name', NEW.new_name, 'reason', NEW.reason));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notify_new_profile ON public.profiles;
CREATE TRIGGER notify_new_profile AFTER INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.trg_notify_new_profile();

DROP TRIGGER IF EXISTS notify_organiser_application ON public.organiser_applications;
CREATE TRIGGER notify_organiser_application AFTER INSERT ON public.organiser_applications
  FOR EACH ROW EXECUTE FUNCTION public.trg_notify_organiser_application();

DROP TRIGGER IF EXISTS notify_tier_request ON public.tier_upgrade_requests;
CREATE TRIGGER notify_tier_request AFTER INSERT ON public.tier_upgrade_requests
  FOR EACH ROW EXECUTE FUNCTION public.trg_notify_tier_request();

DROP TRIGGER IF EXISTS notify_name_change ON public.name_change_requests;
CREATE TRIGGER notify_name_change AFTER INSERT ON public.name_change_requests
  FOR EACH ROW EXECUTE FUNCTION public.trg_notify_name_change();

-- The edge function proves a request came from the database by asking this check
-- (service role only), so no second copy of the secret has to be kept anywhere.
CREATE OR REPLACE FUNCTION public.check_notify_secret(p_secret text) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = public, vault AS $$
  SELECT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'notify_admins_secret' AND decrypted_secret = p_secret);
$$;
REVOKE ALL ON FUNCTION public.check_notify_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_notify_secret(text) TO service_role;
