-- A deleted competition kept its slug, so creating one with the same name hit the unique (series, slug) index and failed with an internal error.
-- Deleting now renames the slug so the name can be used again.
CREATE OR REPLACE FUNCTION public.trg_free_slug_on_delete()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL AND NEW.slug = OLD.slug THEN
    NEW.slug := left(OLD.slug, 80) || '-deleted-' || left(OLD.id::text, 8);
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_free_slug_on_delete ON comp_instances;
CREATE TRIGGER trg_free_slug_on_delete BEFORE UPDATE OF deleted_at ON comp_instances
  FOR EACH ROW EXECUTE FUNCTION trg_free_slug_on_delete();

UPDATE comp_instances SET slug = left(slug, 80) || '-deleted-' || left(id::text, 8)
 WHERE deleted_at IS NOT NULL AND slug NOT LIKE '%-deleted-%';
