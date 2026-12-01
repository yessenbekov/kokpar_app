-- Contest entries: каждая победа в конкурсном матче 1×1
create table if not exists contest_entries (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references auth.users not null,
  rider_name text not null,
  difficulty text not null default 'normal',  -- easy / normal / hard / expert
  points     int  not null default 1,
  season     text not null default to_char(now(), 'YYYY-MM'),
  played_at  timestamptz not null default now()
);

alter table contest_entries enable row level security;

create policy "read all"   on contest_entries for select using (true);
create policy "insert own" on contest_entries for insert with check (auth.uid() = user_id);

-- Вью: сумма очков по игроку и сезону
create or replace view contest_leaderboard as
select
  user_id,
  (array_agg(rider_name order by played_at desc))[1] as rider_name,
  sum(points) as total_points,
  count(*) as wins,
  season,
  max(played_at) as last_win_at
from contest_entries
group by user_id, season
order by total_points desc;
