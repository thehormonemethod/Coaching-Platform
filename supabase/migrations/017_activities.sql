-- Activities a client logs herself, outside her program (walk, run, pilates...)
create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null,
  done_on date not null default current_date,
  minutes int check (minutes is null or (minutes > 0 and minutes <= 1440)),
  distance_km numeric(6,2) check (distance_km is null or (distance_km > 0 and distance_km < 1000)),
  note text,
  created_at timestamptz not null default now()
);
create index if not exists activities_client_day on public.activities (client_id, done_on desc);
alter table public.activities enable row level security;
drop policy if exists "client manages own" on public.activities;
create policy "client manages own" on public.activities for all using (client_id = auth.uid()) with check (client_id = auth.uid());
drop policy if exists "coach reads and edits" on public.activities;
create policy "coach reads and edits" on public.activities for all using (public.coaches(client_id)) with check (public.coaches(client_id));
grant select, insert, update, delete on public.activities to authenticated;
grant all on public.activities to service_role;
