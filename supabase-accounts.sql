-- Gregorious Gambit accounts, ratings and game history.
-- Paste this whole file into Supabase: SQL Editor > New query > Run. Safe to run again.
-- Then: Authentication > Sign In / Providers > Email: turn OFF "Confirm email" (players sign up with a username, not a real email).
--
-- Rating rules (flat +50 / -50, overall = average of the modes) are set by supabase-elo.sql: run it after this file.
-- How rated games work: both players' browsers report the result of an online game. Only when the two reports
-- agree does the game count, and then the database itself updates both Elo ratings. Nobody can write ratings directly.

-- ---------------------------------------------------------------- tables
create table if not exists public.gg_profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  username   text not null unique check (username ~ '^[a-z0-9_]{3,16}$'),
  display    text not null check (display ~ '^[A-Za-z0-9_]{3,16}$' and lower(display) = username),
  created_at timestamptz not null default now()
);

-- One row per player per mode, plus mode 'all' for every rated game together.
create table if not exists public.gg_ratings (
  player  uuid not null references public.gg_profiles (id) on delete cascade,
  mode    text not null check (mode in ('hiddenQueen', 'traitor', 'objective', 'swap', 'mines', 'prophecy', 'shifter', 'gambler', 'powers', 'all')),
  rating  int  not null default 1200,
  games   int  not null default 0,
  wins    int  not null default 0,
  losses  int  not null default 0,
  draws   int  not null default 0,
  primary key (player, mode)
);

-- Each browser's report of an online game (private: only the functions below read it).
create table if not exists public.gg_reports (
  gid        text not null check (char_length(gid) between 6 and 40),
  reporter   uuid not null references public.gg_profiles (id) on delete cascade,
  opponent   uuid not null references public.gg_profiles (id) on delete cascade,
  mode       text not null,
  color      text not null check (color in ('w', 'b')),
  outcome    text not null check (outcome in ('win', 'loss', 'draw')),
  created_at timestamptz not null default now(),
  primary key (gid, reporter)
);

-- Finished online games once both reports are in.
create table if not exists public.gg_games (
  gid         text primary key,
  mode        text not null,
  white       uuid references public.gg_profiles (id) on delete set null,
  black       uuid references public.gg_profiles (id) on delete set null,
  result      text not null check (result in ('w', 'b', 'draw', 'disputed')),
  rated       boolean not null default false,
  white_delta int not null default 0,
  black_delta int not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists gg_games_white on public.gg_games (white, created_at desc);
create index if not exists gg_games_black on public.gg_games (black, created_at desc);

-- Games against Bot v1, Bot 2 and Jules (stats only, not rated).
create table if not exists public.gg_bot_games (
  id         bigint generated always as identity primary key,
  player     uuid not null references public.gg_profiles (id) on delete cascade,
  bot        text not null check (bot in ('v1', 'v2', 'jules')),
  mode       text not null,
  outcome    text not null check (outcome in ('win', 'loss', 'draw')),
  created_at timestamptz not null default now()
);
alter table public.gg_bot_games drop constraint if exists gg_bot_games_bot_check; -- older databases only knew two bots
alter table public.gg_bot_games add constraint gg_bot_games_bot_check check (bot in ('v1', 'v2', 'jules'));
create index if not exists gg_bot_games_player on public.gg_bot_games (player);

-- ---------------------------------------------------------------- security
-- Everyone can read profiles, ratings and finished games. Nothing can be written directly from the website:
-- profiles are made by the sign-up trigger, and ratings only by gg_report.
alter table public.gg_profiles  enable row level security;
alter table public.gg_ratings   enable row level security;
alter table public.gg_reports   enable row level security;
alter table public.gg_games     enable row level security;
alter table public.gg_bot_games enable row level security;

drop policy if exists "Read profiles" on public.gg_profiles;
create policy "Read profiles" on public.gg_profiles for select to anon, authenticated using (true);
drop policy if exists "Read ratings" on public.gg_ratings;
create policy "Read ratings" on public.gg_ratings for select to anon, authenticated using (true);
drop policy if exists "Read games" on public.gg_games;
create policy "Read games" on public.gg_games for select to anon, authenticated using (true);
drop policy if exists "Read bot games" on public.gg_bot_games;
create policy "Read bot games" on public.gg_bot_games for select to anon, authenticated using (true);

revoke all on public.gg_profiles, public.gg_ratings, public.gg_reports, public.gg_games, public.gg_bot_games from anon, authenticated;
grant select on public.gg_profiles, public.gg_ratings, public.gg_games, public.gg_bot_games to anon, authenticated;

-- ---------------------------------------------------------------- sign-up: make the profile
-- The game signs up with metadata { app: 'gerasimos', username: 'Name' }. A taken username makes the sign-up fail.
create or replace function public.gg_handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.raw_user_meta_data ->> 'app', '') = 'gerasimos' then
    insert into public.gg_profiles (id, username, display)
    values (new.id, lower(new.raw_user_meta_data ->> 'username'), new.raw_user_meta_data ->> 'username');
  end if;
  return new;
end $$;

drop trigger if exists gg_on_auth_user_created on auth.users;
create trigger gg_on_auth_user_created after insert on auth.users
  for each row execute function public.gg_handle_new_user();

create or replace function public.gg_username_free(p_username text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.gg_profiles where username = lower(p_username));
$$;

-- ---------------------------------------------------------------- ratings
-- Elo with K = 32. Updates both players and returns the change for player a.
create or replace function public.gg_apply(a uuid, b uuid, p_mode text, score_a numeric) returns int
language plpgsql security definer set search_path = public as $$
declare ra int; rb int; d int;
begin
  insert into public.gg_ratings (player, mode) values (a, p_mode), (b, p_mode) on conflict do nothing;
  select rating into ra from public.gg_ratings where player = a and mode = p_mode for update;
  select rating into rb from public.gg_ratings where player = b and mode = p_mode for update;
  d := round(32 * (score_a - 1.0 / (1 + power(10, (rb - ra) / 400.0))));
  update public.gg_ratings set rating = rating + d, games = games + 1,
    wins = wins + (score_a = 1)::int, losses = losses + (score_a = 0)::int, draws = draws + (score_a = 0.5)::int
    where player = a and mode = p_mode;
  update public.gg_ratings set rating = rating - d, games = games + 1,
    wins = wins + (score_a = 0)::int, losses = losses + (score_a = 1)::int, draws = draws + (score_a = 0.5)::int
    where player = b and mode = p_mode;
  return d;
end $$;
revoke all on function public.gg_apply(uuid, uuid, text, numeric) from public, anon, authenticated;

-- A signed-in player reports how an online game ended. Returns { pending } until the opponent's report is in,
-- then the finished game (with rating changes), or { disputed } if the two reports don't agree.
create or replace function public.gg_report(p_gid text, p_mode text, p_color text, p_outcome text, p_opponent uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); o public.gg_reports; g public.gg_games; score numeric; d int; white uuid; black uuid;
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_opponent is null or p_opponent = me then raise exception 'bad opponent'; end if;
  if p_mode not in ('hiddenQueen', 'traitor', 'objective', 'swap', 'mines', 'prophecy', 'shifter', 'gambler', 'powers') then raise exception 'bad mode'; end if;
  perform pg_advisory_xact_lock(hashtext(p_gid));
  insert into public.gg_reports (gid, reporter, opponent, mode, color, outcome)
    values (p_gid, me, p_opponent, p_mode, p_color, p_outcome) on conflict do nothing;
  select * into g from public.gg_games where gid = p_gid;
  if found then return to_jsonb(g); end if;
  select * into o from public.gg_reports where gid = p_gid and reporter = p_opponent;
  if not found then return jsonb_build_object('pending', true); end if;
  white := case when p_color = 'w' then me else p_opponent end;
  black := case when p_color = 'b' then me else p_opponent end;
  if o.opponent <> me or o.mode <> p_mode or o.color = p_color
     or not ((p_outcome = 'win' and o.outcome = 'loss') or (p_outcome = 'loss' and o.outcome = 'win') or (p_outcome = 'draw' and o.outcome = 'draw')) then
    insert into public.gg_games (gid, mode, white, black, result) values (p_gid, p_mode, white, black, 'disputed')
      returning * into g;
    return to_jsonb(g);
  end if;
  score := case p_outcome when 'win' then 1 when 'draw' then 0.5 else 0 end;
  d := public.gg_apply(me, p_opponent, p_mode, score);
  perform public.gg_apply(me, p_opponent, 'all', score);
  insert into public.gg_games (gid, mode, white, black, result, rated, white_delta, black_delta)
    values (p_gid, p_mode, white, black,
            case when p_outcome = 'draw' then 'draw' when (p_outcome = 'win') = (p_color = 'w') then 'w' else 'b' end,
            true, case when p_color = 'w' then d else -d end, case when p_color = 'b' then d else -d end)
    returning * into g;
  return to_jsonb(g);
end $$;

create or replace function public.gg_bot_result(p_bot text, p_mode text, p_outcome text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into public.gg_bot_games (player, bot, mode, outcome) values (auth.uid(), p_bot, p_mode, p_outcome);
end $$;

-- Everything the profile page shows, in one call.
create or replace function public.gg_profile(p_username text) returns jsonb
language sql stable security definer set search_path = public as $$
  with p as (select * from public.gg_profiles where username = lower(p_username))
  select case when not exists (select 1 from p) then null else jsonb_build_object(
    'id', (select id from p), 'display', (select display from p), 'since', (select created_at from p),
    'ratings', coalesce((select jsonb_agg(to_jsonb(r) - 'player' order by r.mode) from public.gg_ratings r where r.player = (select id from p)), '[]'::jsonb),
    'bots', coalesce((select jsonb_object_agg(bot, s) from (
        select bot, jsonb_build_object('win', count(*) filter (where outcome = 'win'), 'loss', count(*) filter (where outcome = 'loss'), 'draw', count(*) filter (where outcome = 'draw')) s
        from public.gg_bot_games where player = (select id from p) group by bot) x), '{}'::jsonb),
    'recent', coalesce((select jsonb_agg(x order by x.created_at desc) from (
        select g.created_at, g.mode, g.result, g.rated,
               case when g.white = (select id from p) then 'w' else 'b' end as color,
               case when g.white = (select id from p) then g.white_delta else g.black_delta end as delta,
               (select display from public.gg_profiles where id = case when g.white = (select id from p) then g.black else g.white end) as opponent
        from public.gg_games g where g.white = (select id from p) or g.black = (select id from p)
        order by g.created_at desc limit 10) x), '[]'::jsonb)
  ) end;
$$;

grant execute on function public.gg_username_free(text) to anon, authenticated;
grant execute on function public.gg_profile(text) to anon, authenticated;
grant execute on function public.gg_report(text, text, text, text, uuid) to authenticated;
grant execute on function public.gg_bot_result(text, text, text) to authenticated;
revoke execute on function public.gg_report(text, text, text, text, uuid) from public, anon;
revoke execute on function public.gg_bot_result(text, text, text) from public, anon;
