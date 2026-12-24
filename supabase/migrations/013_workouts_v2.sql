-- Workouts v2: exercise library, weekly progression and swaps.
-- Sections, supersets, circuits, timed moves and swap options live inside program_workouts.exercises (jsonb), so they need no new columns.
alter table public.programs add column if not exists progression jsonb;
alter table public.workout_logs add column if not exists swaps jsonb not null default '{}'::jsonb;

create table if not exists public.exercise_library (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name text not null,
  category text,
  equipment text,
  cues text,
  video_url text,
  swaps text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists exercise_library_coach on public.exercise_library (coach_id, name);
alter table public.exercise_library enable row level security;
drop policy if exists "coach manages own" on public.exercise_library;
create policy "coach manages own" on public.exercise_library for all using (coach_id = auth.uid()) with check (coach_id = auth.uid() and public.is_coach());
grant select, insert, update, delete on public.exercise_library to authenticated;
grant all on public.exercise_library to service_role;
