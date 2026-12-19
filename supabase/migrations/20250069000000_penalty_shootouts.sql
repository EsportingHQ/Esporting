-- Knockout games that are level after full time go to a penalty shoot-out.
-- The shoot-out score is kept per game; map_winner is the shoot-out winner.
alter table public.match_maps
  add column if not exists home_penalties integer check (home_penalties is null or home_penalties >= 0),
  add column if not exists away_penalties integer check (away_penalties is null or away_penalties >= 0);
