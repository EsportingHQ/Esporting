-- A single football match (best of 1) that is level can go to a penalty shoot-out.
-- The shoot-out score is kept on the match and the shoot-out winner is the match winner.
alter table public.matches
  add column if not exists home_penalties integer check (home_penalties is null or home_penalties >= 0),
  add column if not exists away_penalties integer check (away_penalties is null or away_penalties >= 0);

do $$
declare
  def text := pg_get_functiondef('public.compute_match_winner(uuid)'::regprocedure);
  new_def text;
begin
  new_def := replace(def,
    'RETURN CASE WHEN hg > ag THEN m.team_home_id WHEN ag > hg THEN m.team_away_id ELSE NULL END;',
    'RETURN CASE WHEN hg > ag THEN m.team_home_id WHEN ag > hg THEN m.team_away_id
      WHEN m.home_penalties IS NOT NULL AND m.away_penalties IS NOT NULL AND m.home_penalties > m.away_penalties THEN m.team_home_id
      WHEN m.home_penalties IS NOT NULL AND m.away_penalties IS NOT NULL AND m.away_penalties > m.home_penalties THEN m.team_away_id
      ELSE NULL END;');
  if new_def = def then raise exception 'compute_match_winner was not patched'; end if;
  execute new_def;
end $$;

-- The shoot-out is logged as its own event
alter table public.match_events drop constraint if exists event_type_valid;
alter table public.match_events add constraint event_type_valid check (event_type in (
  'goal', 'own_goal', 'penalty_goal', 'penalty_miss',
  'yellow_card', 'red_card', 'half_time', 'full_time', 'extra_time',
  'score_update', 'round_end', 'map_end',
  'status_change', 'map_selected', 'mode_selected',
  'correction', 'penalty_shootout'
));
