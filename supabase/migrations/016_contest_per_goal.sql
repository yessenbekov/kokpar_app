-- 016: конкурс 1×1 — очки за каждый гол, лучший матч в зачёт
--
-- Новые правила:
--   * очки матча = голы × ставка сложности (easy=1, normal=2, hard=4, imba=10)
--   * в таблице лидеров — лучший результат за один матч (MAX), не сумма
--   * при равенстве очков — выше тот, кто набрал результат раньше

-- 1. Обновляем ставки сложности в проверочных ограничениях
alter table contest_entries
  drop constraint if exists contest_entries_points_chk;

-- points теперь может быть любым положительным числом (голы × ставка)
alter table contest_entries
  add constraint contest_entries_points_pos check (points > 0) not valid;

-- 2. Перезаписываем функцию записи победы
create or replace function public.submit_contest_win(
  p_difficulty text,
  p_rider_name text,
  p_goals      int default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid       uuid := auth.uid();
  v_now       timestamptz := now();
  v_season    text := to_char(now() at time zone 'Asia/Almaty', 'YYYY-MM');
  v_day_start timestamptz := date_trunc('day', now() at time zone 'Asia/Almaty') at time zone 'Asia/Almaty';
  v_rate      int;
  v_points    int;
  v_last      timestamptz;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'not_authenticated');
  end if;

  v_rate := case p_difficulty
    when 'easy'   then 1
    when 'normal' then 2
    when 'hard'   then 4
    when 'imba'   then 10
    else null
  end;
  if v_rate is null then
    return jsonb_build_object('ok', false, 'reason', 'bad_difficulty');
  end if;

  v_points := greatest(0, coalesce(p_goals, 0)) * v_rate;
  if v_points = 0 then
    -- матч с 0 голами не записываем, но возвращаем ok чтобы не падать
    return jsonb_build_object('ok', true, 'points', 0, 'season', v_season);
  end if;

  -- одна запись за раз для одного игрока
  perform pg_advisory_xact_lock(hashtext('contest:' || v_uid::text));

  select max(played_at) into v_last from contest_entries where user_id = v_uid;
  if v_last is not null and v_now - v_last < interval '60 seconds' then
    return jsonb_build_object('ok', false, 'reason', 'too_fast');
  end if;

  insert into contest_entries (user_id, rider_name, difficulty, points, season, played_at)
  values (v_uid, left(coalesce(nullif(btrim(p_rider_name), ''), 'Шабандоз'), 24),
          p_difficulty, v_points, v_season, v_now);

  return jsonb_build_object('ok', true, 'points', v_points, 'season', v_season);
end;
$$;

revoke all on function public.submit_contest_win(text, text, int) from public, anon;
grant execute on function public.submit_contest_win(text, text, int) to authenticated;

-- 3. Таблица лидеров: лучший матч (MAX points), тай-брейк — кто раньше
create or replace function public.get_contest_leaderboard(p_limit int default 30)
returns table (
  rank         bigint,
  rider_name   text,
  total_points bigint,
  wins         bigint,
  is_me        boolean,
  season       text
)
language sql
stable
security definer
set search_path = public
as $$
  with s as (
    select public.contest_current_season() as season
  ),
  agg as (
    select
      e.user_id,
      (array_agg(e.rider_name order by e.played_at desc))[1] as rider_name,
      max(e.points)::bigint  as total_points,
      count(*)::bigint       as wins
    from contest_entries e
    join s on e.season = s.season
    group by e.user_id
  ),
  best_at as (
    select e.user_id, min(e.played_at) as best_at
    from contest_entries e
    join s on e.season = s.season
    join agg a on e.user_id = a.user_id and e.points = a.total_points
    group by e.user_id
  ),
  ranked as (
    select a.*, b.best_at,
           row_number() over (order by a.total_points desc, b.best_at asc) as rank
    from agg a
    join best_at b on a.user_id = b.user_id
  )
  select r.rank, r.rider_name, r.total_points, r.wins, coalesce(r.user_id = auth.uid(), false) as is_me, s.season
  from ranked r
  cross join s
  where r.rank <= greatest(1, least(coalesce(p_limit, 30), 100))
     or r.user_id = auth.uid()
  order by r.rank;
$$;

grant execute on function public.get_contest_leaderboard(int) to anon, authenticated;

-- 4. Статус игрока: лучший матч + сколько матчей сегодня
create or replace function public.get_my_contest_status()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with s as (
    select
      public.contest_current_season() as season,
      date_trunc('day', now() at time zone 'Asia/Almaty') at time zone 'Asia/Almaty' as day_start
  ),
  agg as (
    select e.user_id, max(e.points)::bigint as total_points, count(*)::bigint as wins
    from contest_entries e
    join s on e.season = s.season
    group by e.user_id
  ),
  best_at as (
    select e.user_id, min(e.played_at) as best_at
    from contest_entries e
    join s on e.season = s.season
    join agg a on e.user_id = a.user_id and e.points = a.total_points
    group by e.user_id
  ),
  ranked as (
    select a.*, b.best_at,
           row_number() over (order by a.total_points desc, b.best_at asc) as rank
    from agg a
    join best_at b on a.user_id = b.user_id
  ),
  me as (select * from ranked where user_id = auth.uid())
  select jsonb_build_object(
    'season',  (select season from s),
    'players', (select count(*) from ranked),
    'rank',    (select rank from me),
    'points',  coalesce((select total_points from me), 0),
    'wins',    coalesce((select wins from me), 0),
    'today',   (select count(*) from contest_entries e, s
                where e.user_id = auth.uid() and e.played_at >= s.day_start),
    'gap',     (select r.total_points - me.total_points + 1
                from ranked r, me where r.rank = me.rank - 1)
  );
$$;

grant execute on function public.get_my_contest_status() to authenticated;
