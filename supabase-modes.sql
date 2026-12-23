-- Gregorious Gambit: makes Historical Chess (and any future mode) count towards ratings, and lets you invite friends to it.
-- At the end it shows one row: historical_chess_is_rated should say true.
-- Paste into Supabase: SQL Editor > New query > Run. Safe to run again.

alter table public.gg_ratings drop constraint if exists gg_ratings_mode_check;
alter table public.gg_ratings add constraint gg_ratings_mode_check check (mode ~ '^[A-Za-z]{2,20}$');
alter table if exists public.gg_invites drop constraint if exists gg_invites_mode_check;
alter table if exists public.gg_invites add constraint gg_invites_mode_check check (mode ~ '^[A-Za-z]{2,20}$' and mode <> 'all');

create or replace function public.gg_report(p_gid text, p_mode text, p_color text, p_outcome text, p_opponent uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); o public.gg_reports; g public.gg_games; score numeric; d int; white uuid; black uuid;
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_opponent is null or p_opponent = me then raise exception 'bad opponent'; end if;
  if p_mode !~ '^[A-Za-z]{2,20}$' or p_mode = 'all' then raise exception 'bad mode'; end if;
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

notify pgrst, 'reload schema';

select exists (select 1 from pg_constraint where conname = 'gg_ratings_mode_check' and pg_get_constraintdef(oid) like '%A-Za-z%')
   and position('A-Za-z' in pg_get_functiondef('public.gg_report(text, text, text, text, uuid)'::regprocedure)) > 0
   as historical_chess_is_rated;
