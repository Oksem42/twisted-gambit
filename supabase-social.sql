-- Gregorious Gambit friends (and achievements, added below). Run AFTER supabase-accounts.sql.
-- Paste this whole file into Supabase: SQL Editor > New query > Run. Safe to run again.

-- ---------------------------------------------------------------- friends
alter table public.gg_profiles add column if not exists last_seen timestamptz;

create table if not exists public.gg_friends (
  requester  uuid not null references public.gg_profiles (id) on delete cascade,
  addressee  uuid not null references public.gg_profiles (id) on delete cascade,
  status     text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);

-- "Come play with me" invites: the code of an online game the sender is hosting.
create table if not exists public.gg_invites (
  id         bigint generated always as identity primary key,
  sender     uuid not null references public.gg_profiles (id) on delete cascade,
  recipient  uuid not null references public.gg_profiles (id) on delete cascade,
  code       text not null check (code ~ '^[A-Z0-9]{5}$'),
  mode       text not null check (mode in ('hiddenQueen', 'traitor', 'objective', 'swap', 'mines', 'prophecy', 'shifter', 'gambler', 'powers')),
  created_at timestamptz not null default now()
);
create index if not exists gg_invites_recipient on public.gg_invites (recipient, created_at desc);

-- Private: the website only reaches these through the functions below.
alter table public.gg_friends enable row level security;
alter table public.gg_invites enable row level security;
revoke all on public.gg_friends, public.gg_invites from anon, authenticated;

create or replace function public.gg_player(p_username text) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare them uuid;
begin
  select id into them from public.gg_profiles where username = lower(trim(p_username));
  if them is null then raise exception 'There''s no player called %.', p_username; end if;
  return them;
end $$;
revoke all on function public.gg_player(text) from public, anon, authenticated;

-- Send a friend request. If they already asked you, you become friends straight away.
create or replace function public.gg_friend_request(p_username text) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); them uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  them := public.gg_player(p_username);
  if them = me then raise exception 'That''s you.'; end if;
  if exists (select 1 from public.gg_friends where requester = them and addressee = me) then
    update public.gg_friends set status = 'accepted' where requester = them and addressee = me;
    return 'accepted';
  end if;
  if exists (select 1 from public.gg_friends where requester = me and addressee = them and status = 'accepted') then return 'already'; end if;
  insert into public.gg_friends (requester, addressee) values (me, them) on conflict do nothing;
  return 'sent';
end $$;

create or replace function public.gg_friend_respond(p_username text, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); them uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  them := public.gg_player(p_username);
  if p_accept then
    update public.gg_friends set status = 'accepted' where requester = them and addressee = me and status = 'pending';
  else
    delete from public.gg_friends where requester = them and addressee = me and status = 'pending';
  end if;
end $$;

-- Remove a friend, cancel your request, or decline theirs.
create or replace function public.gg_friend_remove(p_username text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); them uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  them := public.gg_player(p_username);
  delete from public.gg_friends where (requester = me and addressee = them) or (requester = them and addressee = me);
end $$;

-- Everyone you're connected to: friends, requests to you, requests from you, with ratings and your head-to-head record.
create or replace function public.gg_friends_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  return coalesce((select jsonb_agg(x order by x.online desc, x.display) from (
    select p.username, p.display,
      case when f.status = 'accepted' then 'friend' when f.requester = me then 'outgoing' else 'incoming' end as state,
      coalesce(p.last_seen > now() - interval '2 minutes', false) as online,
      coalesce((select r.rating from public.gg_ratings r where r.player = p.id and r.mode = 'all'), 1200) as rating,
      (select count(*) from public.gg_games g where g.rated and ((g.white = me and g.black = p.id) or (g.white = p.id and g.black = me))) as games,
      (select count(*) from public.gg_games g where g.rated and ((g.white = me and g.black = p.id and g.result = 'w') or (g.black = me and g.white = p.id and g.result = 'b'))) as wins,
      (select count(*) from public.gg_games g where g.rated and ((g.white = p.id and g.black = me and g.result = 'w') or (g.black = p.id and g.white = me and g.result = 'b'))) as losses
    from public.gg_friends f
    join public.gg_profiles p on p.id = case when f.requester = me then f.addressee else f.requester end
    where f.requester = me or f.addressee = me) x), '[]'::jsonb);
end $$;

-- Called every 20 seconds while the game is open: marks you online and returns invites waiting for you.
create or replace function public.gg_ping() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return '[]'::jsonb; end if;
  update public.gg_profiles set last_seen = now() where id = me;
  delete from public.gg_invites where created_at < now() - interval '10 minutes';
  return coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'from', p.display, 'code', i.code, 'mode', i.mode) order by i.created_at)
    from public.gg_invites i join public.gg_profiles p on p.id = i.sender
    where i.recipient = me and i.created_at > now() - interval '3 minutes'), '[]'::jsonb);
end $$;

-- Invite a friend to the game you're hosting.
create or replace function public.gg_invite(p_username text, p_code text, p_mode text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); them uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  them := public.gg_player(p_username);
  if not exists (select 1 from public.gg_friends where status = 'accepted'
                 and ((requester = me and addressee = them) or (requester = them and addressee = me))) then
    raise exception 'You can only invite friends.';
  end if;
  delete from public.gg_invites where sender = me and recipient = them;
  insert into public.gg_invites (sender, recipient, code, mode) values (me, them, upper(p_code), p_mode);
end $$;

create or replace function public.gg_invite_done(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.gg_invites where id = p_id and recipient = auth.uid();
end $$;

do $$
declare f text;
begin
  foreach f in array array['gg_friend_request(text)', 'gg_friend_respond(text, boolean)', 'gg_friend_remove(text)',
                           'gg_friends_list()', 'gg_ping()', 'gg_invite(text, text, text)', 'gg_invite_done(bigint)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------- achievements
create table if not exists public.gg_achievements (
  player    uuid not null references public.gg_profiles (id) on delete cascade,
  code      text not null check (code in ('undercover', 'royal_reveal', 'mission', 'switcheroo', 'minesweeper', 'oracle', 'evolution',
                                          'long_shot', 'big_spender', 'slippery', 'speedrun', 'photo_finish', 'comeback', 'pawn_star',
                                          'untouchable', 'impossible')),
  earned_at timestamptz not null default now(),
  primary key (player, code)
);
alter table public.gg_achievements enable row level security;
drop policy if exists "Read achievements" on public.gg_achievements;
create policy "Read achievements" on public.gg_achievements for select to anon, authenticated using (true);
revoke all on public.gg_achievements from anon, authenticated;
grant select on public.gg_achievements to anon, authenticated;

-- Save unlocked achievements for the signed-in player (unknown codes are ignored; repeats are fine).
create or replace function public.gg_award(p_codes text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  insert into public.gg_achievements (player, code)
    select auth.uid(), c from unnest(p_codes) as c
    where c in ('undercover', 'royal_reveal', 'mission', 'switcheroo', 'minesweeper', 'oracle', 'evolution', 'long_shot', 'big_spender',
                'slippery', 'speedrun', 'photo_finish', 'comeback', 'pawn_star', 'untouchable', 'impossible')
    on conflict do nothing;
end $$;
revoke all on function public.gg_award(text[]) from public, anon;
grant execute on function public.gg_award(text[]) to authenticated;

-- Tell the website's database API about the new tables and functions right away.
notify pgrst, 'reload schema';
