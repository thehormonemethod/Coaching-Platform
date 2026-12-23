-- 012: cycle tracker. Clients log the first day of each period; the app works out the rest.
alter table public.profiles add column if not exists cycle_off boolean not null default false; -- client is not cycling right now
alter table public.profiles add column if not exists contraception text; -- e.g. The pill, Mirena. Shown to the coach as a reminder

create table if not exists public.period_starts (
  client_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  primary key (client_id, day)
);
alter table public.period_starts enable row level security;
drop policy if exists "see" on public.period_starts;
create policy "see" on public.period_starts for select using (public.can_see(client_id));
drop policy if exists "client logs" on public.period_starts;
create policy "client logs" on public.period_starts for all using (client_id = auth.uid()) with check (client_id = auth.uid());
drop policy if exists "coach manages" on public.period_starts;
create policy "coach manages" on public.period_starts for all using (public.coaches(client_id)) with check (public.coaches(client_id));

grant select, insert, update, delete on public.period_starts to authenticated;
grant all on public.period_starts to service_role;
