-- Gregorious Gambit rating rules, version 2: every rated game is worth a flat 50 points
-- (win +50, loss -50, draw 0), and your overall rating is the average of your ratings in the
-- modes you've played. Paste into Supabase: SQL Editor > New query > Run. Safe to run again.

-- A rated game: +50 to the winner, -50 to the loser, nothing for a draw. Returns the change for player a.
create or replace function public.gg_apply(a uuid, b uuid, p_mode text, score_a numeric) returns int
language plpgsql security definer set search_path = public as $$
declare d int := case when score_a = 1 then 50 when score_a = 0 then -50 else 0 end;
begin
  insert into public.gg_ratings (player, mode) values (a, p_mode), (b, p_mode) on conflict do nothing;
  update public.gg_ratings set rating = rating + d, games = games + 1,
    wins = wins + (score_a = 1)::int, losses = losses + (score_a = 0)::int, draws = draws + (score_a = 0.5)::int
    where player = a and mode = p_mode;
  update public.gg_ratings set rating = rating - d, games = games + 1,
    wins = wins + (score_a = 0)::int, losses = losses + (score_a = 1)::int, draws = draws + (score_a = 0.5)::int
    where player = b and mode = p_mode;
  return d;
end $$;
revoke all on function public.gg_apply(uuid, uuid, text, numeric) from public, anon, authenticated;

-- Overall rating = the average of the player's mode ratings, counting only modes they've played (1200 if none).
create or replace function public.gg_refresh_overall(p uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.gg_ratings (player, mode) values (p, 'all') on conflict do nothing;
  update public.gg_ratings set rating = coalesce(
      (select round(avg(r.rating))::int from public.gg_ratings r where r.player = p and r.mode <> 'all' and r.games > 0), 1200)
    where player = p and mode = 'all';
end $$;
revoke all on function public.gg_refresh_overall(uuid) from public, anon, authenticated;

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
  perform public.gg_apply(me, p_opponent, 'all', score); -- keeps the overall win/loss/draw counts
  perform public.gg_refresh_overall(me);                  -- ...and the overall rating becomes the average of the modes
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

-- Bring every existing player's overall rating in line with the new rule right away.
do $$
declare p uuid;
begin
  for p in select distinct player from public.gg_ratings loop
    perform public.gg_refresh_overall(p);
  end loop;
end $$;

notify pgrst, 'reload schema';
