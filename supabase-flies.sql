-- Gregorious Gambit: the fly leaderboard (Fly Coach mode).
-- Each signed-in player has one fly on the server: its name, outfit, lesson count and rating. The brain itself stays
-- on the player's device. Online Fly Coach games change the two flies' ratings (+50 / -50, nothing for a draw) once
-- both coaches report the same result, like rated games between players.
-- Run after supabase-accounts.sql. Paste into Supabase: SQL Editor > New query > Run. Safe to run again.
-- At the end it shows one row: fly_leaderboard_ready should say true.

create table if not exists public.gg_flies (
  owner      uuid primary key references public.gg_profiles (id) on delete cascade,
  name       text not null default 'The Fly' check (char_length(name) between 1 and 16),
  look       jsonb not null default '{}'::jsonb check (jsonb_typeof(look) = 'object' and pg_column_size(look) < 600),
  lessons    int not null default 0 check (lessons >= 0),
  rating     int not null default 1200,
  games      int not null default 0,
  wins       int not null default 0,
  losses     int not null default 0,
  draws      int not null default 0,
  updated_at timestamptz not null default now()
);
create index if not exists gg_flies_rating on public.gg_flies (rating desc);

-- Each coach's report of an online Fly Coach game (private: only the functions below read it).
create table if not exists public.gg_fly_reports (
  gid        text not null check (char_length(gid) between 6 and 40),
  reporter   uuid not null references public.gg_profiles (id) on delete cascade,
  opponent   uuid not null references public.gg_profiles (id) on delete cascade,
  color      text not null check (color in ('w', 'b')),
  outcome    text not null check (outcome in ('win', 'loss', 'draw')),
  created_at timestamptz not null default now(),
  primary key (gid, reporter)
);

-- Finished Fly Coach games once both reports are in.
create table if not exists public.gg_fly_games (
  gid          text primary key,
  white        uuid references public.gg_profiles (id) on delete set null,
  black        uuid references public.gg_profiles (id) on delete set null,
  white_fly    text,
  black_fly    text,
  result       text not null check (result in ('w', 'b', 'draw', 'disputed')),
  rated        boolean not null default false,
  white_delta  int not null default 0,
  black_delta  int not null default 0,
  white_rating int,
  black_rating int,
  created_at   timestamptz not null default now()
);

alter table public.gg_flies       enable row level security;
alter table public.gg_fly_reports enable row level security;
alter table public.gg_fly_games   enable row level security;
drop policy if exists "Read flies" on public.gg_flies;
create policy "Read flies" on public.gg_flies for select to anon, authenticated using (true);
drop policy if exists "Read fly games" on public.gg_fly_games;
create policy "Read fly games" on public.gg_fly_games for select to anon, authenticated using (true);
revoke all on public.gg_flies, public.gg_fly_reports, public.gg_fly_games from anon, authenticated;
grant select on public.gg_flies, public.gg_fly_games to anon, authenticated;

-- Save your own fly's name, outfit and lesson count. Nobody can change a rating this way.
create or replace function public.gg_fly_save(p_name text, p_look jsonb, p_lessons int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); f public.gg_flies; n text := coalesce(nullif(left(trim(coalesce(p_name, '')), 16), ''), 'The Fly');
        l jsonb := case when jsonb_typeof(p_look) = 'object' and pg_column_size(p_look) < 600 then p_look else '{}'::jsonb end;
begin
  if me is null then raise exception 'not signed in'; end if;
  insert into public.gg_flies (owner, name, look, lessons) values (me, n, l, greatest(0, least(coalesce(p_lessons, 0), 1000000)))
    on conflict (owner) do update set name = excluded.name, look = excluded.look, lessons = excluded.lessons, updated_at = now()
    returning * into f;
  return to_jsonb(f);
end $$;
grant execute on function public.gg_fly_save(text, jsonb, int) to authenticated;
revoke execute on function public.gg_fly_save(text, jsonb, int) from public, anon;

-- Report how a Fly Coach game ended. Returns { pending } until the other coach reports too, then the finished game.
create or replace function public.gg_fly_report(p_gid text, p_color text, p_outcome text, p_opponent uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); o public.gg_fly_reports; g public.gg_fly_games; d int; white uuid; black uuid;
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_opponent is null or p_opponent = me then raise exception 'bad opponent'; end if;
  perform pg_advisory_xact_lock(hashtext('fly:' || p_gid));
  insert into public.gg_fly_reports (gid, reporter, opponent, color, outcome)
    values (p_gid, me, p_opponent, p_color, p_outcome) on conflict do nothing;
  select * into g from public.gg_fly_games where gid = p_gid;
  if found then return to_jsonb(g); end if;
  select * into o from public.gg_fly_reports where gid = p_gid and reporter = p_opponent;
  if not found then return jsonb_build_object('pending', true); end if;
  white := case when p_color = 'w' then me else p_opponent end;
  black := case when p_color = 'b' then me else p_opponent end;
  insert into public.gg_flies (owner) values (me), (p_opponent) on conflict do nothing;
  if o.opponent <> me or o.color = p_color
     or not ((p_outcome = 'win' and o.outcome = 'loss') or (p_outcome = 'loss' and o.outcome = 'win') or (p_outcome = 'draw' and o.outcome = 'draw')) then
    insert into public.gg_fly_games (gid, white, black, result) values (p_gid, white, black, 'disputed') returning * into g;
    return to_jsonb(g);
  end if;
  d := case p_outcome when 'win' then 50 when 'loss' then -50 else 0 end; -- the change for my fly
  update public.gg_flies set rating = greatest(100, rating + d), games = games + 1,
    wins = wins + (d > 0)::int, losses = losses + (d < 0)::int, draws = draws + (d = 0)::int where owner = me;
  update public.gg_flies set rating = greatest(100, rating - d), games = games + 1,
    wins = wins + (d < 0)::int, losses = losses + (d > 0)::int, draws = draws + (d = 0)::int where owner = p_opponent;
  insert into public.gg_fly_games (gid, white, black, white_fly, black_fly, result, rated, white_delta, black_delta, white_rating, black_rating)
    select p_gid, white, black, wf.name, bf.name,
           case when p_outcome = 'draw' then 'draw' when (p_outcome = 'win') = (p_color = 'w') then 'w' else 'b' end,
           true, case when p_color = 'w' then d else -d end, case when p_color = 'b' then d else -d end, wf.rating, bf.rating
      from public.gg_flies wf, public.gg_flies bf where wf.owner = white and bf.owner = black
    returning * into g;
  return to_jsonb(g);
end $$;
grant execute on function public.gg_fly_report(text, text, text, uuid) to authenticated;
revoke execute on function public.gg_fly_report(text, text, text, uuid) from public, anon;

notify pgrst, 'reload schema';

select to_regclass('public.gg_flies') is not null and to_regclass('public.gg_fly_games') is not null
   and to_regprocedure('public.gg_fly_report(text, text, text, uuid)') is not null as fly_leaderboard_ready;
