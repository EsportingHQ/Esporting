-- MLBB and MLBB Women are separate titles (no parent link).
update game_titles set parent_game_id = null where slug = 'mlbb-women';
-- Player/game assignments of deleted competitions no longer show on team or player pages.
delete from player_game_assignments a using comp_instances c
 where a.comp_instance_id = c.id and c.deleted_at is not null;
