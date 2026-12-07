-- 주식 게임 Supabase 테이블
-- Supabase 대시보드 → SQL Editor 에 붙여 넣고 실행하세요.

create table if not exists public.games (
  code text primary key,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.players (
  code text not null references public.games(code) on delete cascade,
  nickname text not null,
  token text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (code, nickname)
);

-- 수업용 간단 정책: 로그인 없이 anon 키로 읽기/쓰기 허용
alter table public.games enable row level security;
alter table public.players enable row level security;

drop policy if exists "games anon all" on public.games;
create policy "games anon all" on public.games for all to anon using (true) with check (true);

drop policy if exists "players anon all" on public.players;
create policy "players anon all" on public.players for all to anon using (true) with check (true);

-- 실시간 구독(Realtime) 켜기
alter publication supabase_realtime add table public.games;
alter publication supabase_realtime add table public.players;

-- 오래된 게임 정리 (필요할 때 직접 실행)
-- delete from public.games where updated_at < now() - interval '1 day';
