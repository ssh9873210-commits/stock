-- 골드 주식 게임 Supabase 테이블
-- Supabase 대시보드 → SQL Editor → New query 에 전부 붙여 넣고 Run 을 누르세요.
-- 여러 번 실행해도 괜찮아요.

-- 1) 게임 표: 게임 하나당 한 줄 (가격, 라운드, 순위 등 전체 상태)
create table if not exists public.games (
  code text primary key,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

-- 2) 학생 표: 학생 한 명당 한 줄 (골드, 보유 주식 등)
create table if not exists public.players (
  code text not null references public.games(code) on delete cascade,
  nickname text not null,
  token text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (code, nickname)
);

-- 3) 로그인 없이 공개 키(anon / publishable)로 읽고 쓰기 허용 (수업용)
grant usage on schema public to anon;
grant select, insert, update, delete on public.games, public.players to anon;

alter table public.games enable row level security;
alter table public.players enable row level security;

drop policy if exists "games anon all" on public.games;
create policy "games anon all" on public.games for all to anon using (true) with check (true);

drop policy if exists "players anon all" on public.players;
create policy "players anon all" on public.players for all to anon using (true) with check (true);

-- 4) 실시간 알림(Realtime) 켜기
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'games') then
    alter publication supabase_realtime add table public.games;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'players') then
    alter publication supabase_realtime add table public.players;
  end if;
end $$;

-- 5) 확인: 아래 결과에 games, players 두 줄이 보이면 성공
select tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public';

-- (필요할 때만) 하루 지난 게임 지우기: 앞의 -- 를 지우고 이 줄만 실행
-- delete from public.games where updated_at < now() - interval '1 day';
