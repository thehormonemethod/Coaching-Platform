-- Workouts: program templates, client programs (copies you can tweak), a calendar, and logs.

-- A program is a template (client_id is null) or a client's own copy.
create table if not exists public.programs (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references public.profiles(id),
  client_id uuid references public.profiles(id) on delete cascade,
  title text not null,
  location text not null default 'Gym', -- Gym or Home
  weeks int not null default 8 check (weeks between 1 and 52),
  notes text,
  start_date date,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.programs enable row level security;
drop policy if exists "coach manages" on public.programs;
create policy "coach manages" on public.programs for all using (coach_id = auth.uid()) with check (coach_id = auth.uid());
drop policy if exists "client reads own" on public.programs;
create policy "client reads own" on public.programs for select using (client_id = auth.uid());

-- Workouts inside a program. exercises: [{ name, sets, reps, rest, video, notes }]
create table if not exists public.program_workouts (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs(id) on delete cascade,
  title text not null,
  position int not null default 0,
  notes text,
  exercises jsonb not null default '[]'
);
alter table public.program_workouts enable row level security;
create or replace function public.can_see_program(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from programs where id = p and (coach_id = auth.uid() or client_id = auth.uid()));
$$;
create or replace function public.owns_program(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from programs where id = p and coach_id = auth.uid());
$$;
drop policy if exists "coach manages" on public.program_workouts;
create policy "coach manages" on public.program_workouts for all using (public.owns_program(program_id)) with check (public.owns_program(program_id));
drop policy if exists "client reads" on public.program_workouts;
create policy "client reads" on public.program_workouts for select using (public.can_see_program(program_id));

-- The calendar: which workout falls on which day. Clients can move their own.
create table if not exists public.workout_days (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  workout_id uuid not null references public.program_workouts(id) on delete cascade,
  on_date date not null,
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists workout_days_client_date on public.workout_days (client_id, on_date);
alter table public.workout_days enable row level security;
drop policy if exists "coach manages" on public.workout_days;
create policy "coach manages" on public.workout_days for all using (public.coaches(client_id)) with check (public.coaches(client_id));
drop policy if exists "client reads and moves own" on public.workout_days;
create policy "client reads and moves own" on public.workout_days for select using (client_id = auth.uid());
drop policy if exists "client updates own" on public.workout_days;
create policy "client updates own" on public.workout_days for update using (client_id = auth.uid()) with check (client_id = auth.uid());

-- What the client actually did. sets: { "<exercise index>": [{ reps, weight, done }] }
create table if not exists public.workout_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  workout_id uuid references public.program_workouts(id) on delete set null,
  day_id uuid references public.workout_days(id) on delete set null,
  title text not null,
  done_on date not null default current_date,
  sets jsonb not null default '{}',
  quick boolean not null default false, -- ticked done without tracking
  notes text,
  created_at timestamptz not null default now()
);
alter table public.workout_logs enable row level security;
drop policy if exists "client manages own" on public.workout_logs;
create policy "client manages own" on public.workout_logs for all using (client_id = auth.uid()) with check (client_id = auth.uid());
drop policy if exists "coach reads and edits" on public.workout_logs;
create policy "coach reads and edits" on public.workout_logs for all using (public.coaches(client_id)) with check (public.coaches(client_id));

grant select, insert, update, delete on public.programs, public.program_workouts, public.workout_days, public.workout_logs to authenticated;
