-- 015: конкурс 1×1 — победы записывает только сервер
--
-- Было: клиент сам вставлял строки в contest_entries (policy "insert own"),
-- поэтому любой мог через консоль браузера дописать себе очки.
-- Стало:
--   * прямые INSERT с клиента запрещены;
--   * победа записывается функцией submit_contest_win(): очки по сложности
--     считает сервер, сезон — по времени Алматы (UTC+5);
--   * не чаще одной победы в 60 секунд (матч короче минуты не бывает);
--   * в зачёт идут не больше 10 побед в сутки (по Алматы);
--   * таблица лидеров и статус игрока считаются на сервере.

-- 1. Проверки на сами данные (существующие строки не перепроверяем)
alter table contest_entries
  drop constraint if exists contest_entries_difficulty_chk,
  drop constraint if exists contest_entries_points_chk;

alter table contest_entries
  add constraint contest_entries_difficulty_chk
    check (difficulty in ('easy', 'normal', 'hard', 'imba')) not valid,
  add constraint contest_entries_points_chk
    check (
      (difficulty = 'easy'   and points = 1) or
      (difficulty = 'normal' and points = 2) or
      (difficulty = 'hard'   and points = 3) or
      (difficulty = 'imba'   and points = 10)
    ) not valid;

alter table contest_entries
  alter column season set default to_char(now() at time zone 'Asia/Almaty', 'YYYY-MM');

create index if not exists contest_entries_season_idx on contest_entries (season, user_id);
create index if not exists contest_entries_user_played_idx on contest_entries (user_id, played_at desc);

-- 2. Клиент больше не может вставлять строки напрямую
drop policy if exists "insert own" on contest_entries;
revoke insert, update, delete on contest_entries from anon, authenticated;

-- 3. Сезон по Алматы
create or replace function public.contest_current_season()
returns text
language sql
stable
as $$
  select to_char(now() at time zone 'Asia/Almaty', 'YYYY-MM');
$$;

-- 4. Запись победы
create or replace function public.submit_contest_win(p_difficulty text, p_rider_name text)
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
  v_points    int;
  v_last      timestamptz;
  v_today     int;
  v_name      text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'not_authenticated');
  end if;

  v_points := case p_difficulty
    when 'easy'   then 1
    when 'normal' then 2
    when 'hard'   then 3
    when 'imba'   then 10
    else null
  end;
  if v_points is null then
    return jsonb_build_object('ok', false, 'reason', 'bad_difficulty');
  end if;

  -- одна запись за раз для одного игрока
  perform pg_advisory_xact_lock(hashtext('contest:' || v_uid::text));

  select max(played_at) into v_last from contest_entries where user_id = v_uid;
  if v_last is not null and v_now - v_last < interval '60 seconds' then
    return jsonb_build_object('ok', false, 'reason', 'too_fast');
  end if;

  select count(*) into v_today
  from contest_entries
  where user_id = v_uid and played_at >= v_day_start;
  if v_today >= 10 then
    return jsonb_build_object('ok', false, 'reason', 'daily_limit', 'today', v_today);
  end if;

  v_name := left(coalesce(nullif(btrim(p_rider_name), ''), 'Шабандоз'), 24);

  insert into contest_entries (user_id, rider_name, difficulty, points, season, played_at)
  values (v_uid, v_name, p_difficulty, v_points, v_season, v_now);

  return jsonb_build_object('ok', true, 'points', v_points, 'season', v_season, 'today', v_today + 1);
end;
$$;

revoke all on function public.submit_contest_win(text, text) from public, anon;
grant execute on function public.submit_contest_win(text, text) to authenticated;

-- 5. Таблица лидеров текущего сезона: топ N + строка текущего игрока
--    Равенство очков: выше тот, кто набрал их раньше.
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
      sum(e.points)::bigint as total_points,
      count(*)::bigint as wins,
      max(e.played_at) as last_win_at
    from contest_entries e
    join s on e.season = s.season
    group by e.user_id
  ),
  ranked as (
    select a.*, row_number() over (order by a.total_points desc, a.last_win_at asc) as rank
    from agg a
  )
  select r.rank, r.rider_name, r.total_points, r.wins, coalesce(r.user_id = auth.uid(), false) as is_me, s.season
  from ranked r
  cross join s
  where r.rank <= greatest(1, least(coalesce(p_limit, 30), 100))
     or r.user_id = auth.uid()
  order by r.rank;
$$;

grant execute on function public.get_contest_leaderboard(int) to anon, authenticated;

-- 6. Статус текущего игрока: место, очки, побед сегодня, сколько до места выше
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
    select e.user_id, sum(e.points)::bigint as total_points, count(*)::bigint as wins, max(e.played_at) as last_win_at
    from contest_entries e
    join s on e.season = s.season
    group by e.user_id
  ),
  ranked as (
    select a.*, row_number() over (order by a.total_points desc, a.last_win_at asc) as rank
    from agg a
  ),
  me as (
    select * from ranked where user_id = auth.uid()
  )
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
