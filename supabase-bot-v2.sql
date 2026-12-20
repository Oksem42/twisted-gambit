-- Lets games against Bot v2 be saved to players' stats. Run once in the SQL Editor. Safe to run again.
alter table public.gg_bot_games drop constraint if exists gg_bot_games_bot_check;
alter table public.gg_bot_games add constraint gg_bot_games_bot_check check (bot in ('v1', 'v2', 'jules'));
