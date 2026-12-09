-- Gerasimos Gambit: rating floor, anti-farming, blocking and reporting. Run after supabase-elo.sql.
-- Paste into Supabase: SQL Editor > New query > Run. Safe to run again.

-- ---------------------------------------------------------------- rating floor: nobody drops below 100
create or replace function public.gg_apply(a uuid, b uuid, p_mode text, score_a numeric) returns int
language plpgsql security definer set search_path = public as $$
declare d int := case when score_a = 1 then 50 when score_a = 0 then -50 else 0 end;
begin
  insert into public.gg_ratings (player, mode) values (a, p_mode), (b, p_mode) on conflict do nothing;
  update public.gg_ratings set rating = greatest(100, rating + d), games = games + 1,
    wins = wins + (score_a = 1)::int, losses = losses + (score_a = 0)::int, draws = draws + (score_a = 0.5)::int
    where player = a and mode = p_mode;
  update public.gg_ratings set rating = greatest(100, rating - d), games = games + 1,
    wins = wins + (score_a = 0)::int, losses = losses + (score_a = 1)::int, draws = draws + (score_a = 0.5)::int
    where player = b and mode = p_mode;
  return d;
end $$;
revoke all on function public.gg_apply(uuid, uuid, text, numeric) from public, anon, authenticated;

-- ---------------------------------------------------------------- anti-farming: 3 rated games a day per pair of players
create or replace function public.gg_report(p_gid text, p_mode text, p_color text, p_outcome text, p_opponent uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); o public.gg_reports; g public.gg_games; score numeric; d int; white uuid; black uuid; today int;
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
    insert into public.gg_games (gid, mode, white, black, result) values (p_gid, p_mode, white, black, 'disputed') returning * into g;
    return to_jsonb(g);
  end if;
  select count(*) into today from public.gg_games
    where rated and created_at > now() - interval '24 hours'
      and ((gg_games.white = me and gg_games.black = p_opponent) or (gg_games.white = p_opponent and gg_games.black = me));
  if today >= 3 then -- the same two players: only their first 3 games in 24 hours change ratings
    insert into public.gg_games (gid, mode, white, black, result, rated)
      values (p_gid, p_mode, white, black,
              case when p_outcome = 'draw' then 'draw' when (p_outcome = 'win') = (p_color = 'w') then 'w' else 'b' end, false)
      returning * into g;
    return to_jsonb(g) || jsonb_build_object('limit', true);
  end if;
  score := case p_outcome when 'win' then 1 when 'draw' then 0.5 else 0 end;
  d := public.gg_apply(me, p_opponent, p_mode, score);
  perform public.gg_apply(me, p_opponent, 'all', score);
  perform public.gg_refresh_overall(me);
  perform public.gg_refresh_overall(p_opponent);
  insert into public.gg_games (gid, mode, white, black, result, rated, white_delta, black_delta)
    values (p_gid, p_mode, white, black,
            case when p_outcome = 'draw' then 'draw' when (p_outcome = 'win') = (p_color = 'w') then 'w' else 'b' end,
            true, case when p_color = 'w' then d else -d end, case when p_color = 'b' then d else -d end)
    returning * into g;
  return to_jsonb(g);
end $$;
grant execute on function public.gg_report(text, text, text, text, uuid) to authenticated;
revoke execute on function public.gg_report(text, text, text, text, uuid) from public, anon;

-- ---------------------------------------------------------------- blocking
create table if not exists public.gg_blocks (
  blocker    uuid not null references public.gg_profiles (id) on delete cascade,
  blocked    uuid not null references public.gg_profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
alter table public.gg_blocks enable row level security;
revoke all on public.gg_blocks from anon, authenticated;

-- Block someone: removes any friendship or request between you and stops them sending you either again.
create or replace function public.gg_block(p_username text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); them uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  them := public.gg_player(p_username);
  if them = me then raise exception 'That''s you.'; end if;
  insert into public.gg_blocks (blocker, blocked) values (me, them) on conflict do nothing;
  delete from public.gg_friends where (requester = me and addressee = them) or (requester = them and addressee = me);
  delete from public.gg_invites where (sender = me and recipient = them) or (sender = them and recipient = me);
end $$;
create or replace function public.gg_unblock(p_username text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  delete from public.gg_blocks where blocker = auth.uid() and blocked = public.gg_player(p_username);
end $$;
-- The players you've blocked (for the friends list and for skipping them in random matchmaking).
create or replace function public.gg_my_blocks() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'username', p.username, 'display', p.display) order by p.display), '[]'::jsonb)
  from public.gg_blocks b join public.gg_profiles p on p.id = b.blocked where b.blocker = auth.uid();
$$;

-- Friend requests and invites can't reach someone who blocked you (or whom you blocked).
create or replace function public.gg_friend_request(p_username text) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); them uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  them := public.gg_player(p_username);
  if them = me then raise exception 'That''s you.'; end if;
  if exists (select 1 from public.gg_blocks where (blocker = them and blocked = me) or (blocker = me and blocked = them)) then
    raise exception 'You can''t add that player.';
  end if;
  if exists (select 1 from public.gg_friends where requester = them and addressee = me) then
    update public.gg_friends set status = 'accepted' where requester = them and addressee = me;
    return 'accepted';
  end if;
  if exists (select 1 from public.gg_friends where requester = me and addressee = them and status = 'accepted') then return 'already'; end if;
  insert into public.gg_friends (requester, addressee) values (me, them) on conflict do nothing;
  return 'sent';
end $$;

-- ---------------------------------------------------------------- reporting
-- Reports land here for you to read in Supabase: Table Editor > gg_player_reports.
create table if not exists public.gg_player_reports (
  id         bigint generated always as identity primary key,
  reporter   uuid not null references public.gg_profiles (id) on delete cascade,
  reported   uuid not null references public.gg_profiles (id) on delete cascade,
  reason     text not null check (reason in ('name', 'cheating', 'harassment', 'other')),
  note       text check (char_length(note) <= 300),
  game       text,
  created_at timestamptz not null default now()
);
alter table public.gg_player_reports enable row level security;
revoke all on public.gg_player_reports from anon, authenticated;

create or replace function public.gg_report_player(p_username text, p_reason text, p_note text, p_game text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); them uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  them := public.gg_player(p_username);
  if them = me then raise exception 'That''s you.'; end if;
  if (select count(*) from public.gg_player_reports where reporter = me and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'You''ve sent a lot of reports. Try again later.';
  end if;
  insert into public.gg_player_reports (reporter, reported, reason, note, game)
    values (me, them, p_reason, nullif(left(trim(coalesce(p_note, '')), 300), ''), left(p_game, 40));
end $$;

do $$
declare f text;
begin
  foreach f in array array['gg_block(text)', 'gg_unblock(text)', 'gg_my_blocks()', 'gg_friend_request(text)', 'gg_report_player(text, text, text, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
