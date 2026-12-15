-- eFootball (console / PC) as its own title beside eFootball Mobile, like EAFC and FC Mobile.
INSERT INTO public.game_titles (game_type_id, name, slug, short_code, cover_image_url, is_active)
SELECT game_type_id, 'eFootball', 'efootball', 'EFBC', cover_image_url, true
  FROM public.game_titles
 WHERE slug = 'efootball-mobile'
   AND NOT EXISTS (SELECT 1 FROM public.game_titles WHERE slug = 'efootball');

INSERT INTO public.modes (game_title_id, name, slug, metric_type, unit_label, win_condition, is_active)
SELECT w.id, m.name, m.slug, m.metric_type, m.unit_label, m.win_condition, m.is_active
  FROM public.modes m
  JOIN public.game_titles o ON o.id = m.game_title_id AND o.slug = 'efootball-mobile'
  JOIN public.game_titles w ON w.slug = 'efootball'
 WHERE NOT EXISTS (SELECT 1 FROM public.modes x WHERE x.game_title_id = w.id);

INSERT INTO public.maps (game_title_id, name, slug, image_url, is_active, is_approved)
SELECT w.id, m.name, m.slug, m.image_url, m.is_active, m.is_approved
  FROM public.maps m
  JOIN public.game_titles o ON o.id = m.game_title_id AND o.slug = 'efootball-mobile'
  JOIN public.game_titles w ON w.slug = 'efootball'
 WHERE NOT EXISTS (SELECT 1 FROM public.maps x WHERE x.game_title_id = w.id);

INSERT INTO public.scoring_metrics (game_title_id, metric_type, unit_label, win_condition, allows_draw, notes)
SELECT w.id, s.metric_type, s.unit_label, s.win_condition, s.allows_draw, s.notes
  FROM public.scoring_metrics s
  JOIN public.game_titles o ON o.id = s.game_title_id AND o.slug = 'efootball-mobile'
  JOIN public.game_titles w ON w.slug = 'efootball'
 WHERE NOT EXISTS (SELECT 1 FROM public.scoring_metrics x WHERE x.game_title_id = w.id);
