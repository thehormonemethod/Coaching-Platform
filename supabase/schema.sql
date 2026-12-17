-- Coaching platform: stage 1 (Core) database
-- Paste this whole file into Supabase > SQL Editor > New query, then press Run.
-- Safe to run once on a fresh project.
--
-- Built so later stages slot in as new tables that hang off profiles(id):
--   Stage 2: programs, workouts, exercises, workout_logs, meal_plans, macro_targets, food_logs
--   Stage 3: subscriptions (Stripe), automations, challenges, challenge_entries, community_posts

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- people
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  role text not null default 'client' check (role in ('coach', 'client')),
  coach_id uuid references public.profiles(id) on delete set null,
  full_name text not null default '',
  email text,
  phone text,
  avatar_path text,
  sex text,
  birth_date date,
  height_cm numeric,
  status text not null default 'active' check (status in ('active', 'paused', 'archived')),
  plan_name text,
  start_date date default current_date,
  end_date date,
  checkin_form_id uuid,
  checkin_day int not null default 0 check (checkin_day between 0 and 6), -- 0 = Sunday
  timezone text not null default 'Australia/Sydney',
  tags text[] not null default '{}',
  last_active_at timestamptz,
  created_at timestamptz not null default now()
);

-- Helpers used by the access rules below
create or replace function public.is_coach() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'coach');
$$;

create or replace function public.coaches(client uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = client and coach_id = auth.uid());
$$;

create or replace function public.my_coach_id() returns uuid
language sql stable security definer set search_path = public as $$
  select coach_id from profiles where id = auth.uid();
$$;

-- Can the signed in person see this client's things? (the client, or their coach)
create or replace function public.can_see(client uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select client = auth.uid() or public.coaches(client);
$$;

-- New sign ups: the very first person becomes the coach.
-- Clients are created by the coach from inside the app (see netlify/functions/create-client).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  has_coach boolean;
begin
  select exists (select 1 from profiles where role = 'coach') into has_coach;
  insert into profiles (id, email, full_name, role, coach_id)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    case when has_coach then 'client' else 'coach' end,
    nullif(new.raw_app_meta_data->>'coach_id', '')::uuid -- only the server can set this
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
create policy "see self, coach sees clients" on public.profiles for select
  using (id = auth.uid() or coach_id = auth.uid() or id = public.my_coach_id());
create policy "update self" on public.profiles for update using (id = auth.uid());
create policy "coach updates clients" on public.profiles for update using (coach_id = auth.uid());

-- Clients can edit their own details but never their role, coach or plan.
create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_coach() then
    new.role := old.role;
    new.coach_id := old.coach_id;
    new.status := old.status;
    new.plan_name := old.plan_name;
    new.checkin_form_id := old.checkin_form_id;
    new.checkin_day := old.checkin_day;
    new.start_date := old.start_date;
    new.end_date := old.end_date;
    new.tags := old.tags;
  end if;
  return new;
end $$;
create trigger protect_profile before update on public.profiles
  for each row execute function public.protect_profile();

-- ---------------------------------------------------------------- coach notes (private to the coach)
create table public.coach_notes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  coach_id uuid not null default auth.uid() references public.profiles(id),
  body text not null,
  pinned boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.coach_notes enable row level security;
create policy "coach only" on public.coach_notes for all
  using (coach_id = auth.uid()) with check (coach_id = auth.uid() and public.coaches(client_id));

-- ---------------------------------------------------------------- tasks (coach to-do list)
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references public.profiles(id),
  client_id uuid references public.profiles(id) on delete cascade,
  title text not null,
  notes text,
  due_date date,
  done_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.tasks enable row level security;
create policy "coach only" on public.tasks for all using (coach_id = auth.uid()) with check (coach_id = auth.uid());

-- ---------------------------------------------------------------- check-ins
create table public.checkin_forms (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references public.profiles(id),
  title text not null,
  intro text,
  -- [{ "id": "q1", "label": "Biggest win?", "type": "text|long|number|scale|yesno|photos", "required": true }]
  questions jsonb not null default '[]',
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.profiles add constraint profiles_checkin_form_fk
  foreign key (checkin_form_id) references public.checkin_forms(id) on delete set null;
alter table public.checkin_forms enable row level security;
create policy "coach manages" on public.checkin_forms for all using (coach_id = auth.uid()) with check (coach_id = auth.uid());
create policy "clients read their coach's forms" on public.checkin_forms for select
  using (coach_id = public.my_coach_id());

create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  form_id uuid references public.checkin_forms(id) on delete set null,
  form_snapshot jsonb, -- the questions as they were when answered
  answers jsonb not null default '{}',
  photo_paths text[] not null default '{}',
  submitted_at timestamptz not null default now(),
  review text,
  review_audio_path text,
  focus jsonb not null default '[]',          -- homework set with this review: ["Protein at breakfast", ...]
  focus_followup jsonb not null default '{}', -- how the previous focus went: { "0": "done" | "partly" | "not" }
  reviewed_at timestamptz
);
alter table public.checkins enable row level security;
create policy "see" on public.checkins for select using (public.can_see(client_id));
create policy "client submits" on public.checkins for insert with check (client_id = auth.uid());
create policy "coach reviews" on public.checkins for update using (public.coaches(client_id));

-- ---------------------------------------------------------------- measurements (weight, waist, hips, sleep...)
create table public.metric_entries (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  metric text not null,           -- 'weight', 'waist', 'hips', 'chest', 'thigh', 'sleep', ...
  value numeric not null,
  unit text not null default '',  -- 'kg', 'cm', 'hrs'
  measured_on date not null default current_date,
  checkin_id uuid references public.checkins(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.metric_entries (client_id, metric, measured_on);
alter table public.metric_entries enable row level security;
create policy "see" on public.metric_entries for select using (public.can_see(client_id));
create policy "write" on public.metric_entries for all using (public.can_see(client_id)) with check (public.can_see(client_id));

-- ---------------------------------------------------------------- habits
create table public.habits (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  details text,
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.habits enable row level security;
create policy "see" on public.habits for select using (public.can_see(client_id));
create policy "coach manages" on public.habits for all using (public.coaches(client_id)) with check (public.coaches(client_id));

create table public.habit_logs (
  habit_id uuid not null references public.habits(id) on delete cascade,
  client_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  day date not null,
  done boolean not null default true,
  primary key (habit_id, day)
);
alter table public.habit_logs enable row level security;
create policy "see" on public.habit_logs for select using (public.can_see(client_id));
create policy "client logs" on public.habit_logs for all using (client_id = auth.uid()) with check (client_id = auth.uid());

-- ---------------------------------------------------------------- protocols (PDFs etc, newest = current)
create table public.protocols (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  notes text,
  file_path text,
  ends_on date,
  created_at timestamptz not null default now()
);
alter table public.protocols enable row level security;
create policy "see" on public.protocols for select using (public.can_see(client_id));
create policy "coach manages" on public.protocols for all using (public.coaches(client_id)) with check (public.coaches(client_id));

-- ---------------------------------------------------------------- messaging (one conversation per client)
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  sender_id uuid not null default auth.uid() references public.profiles(id),
  body text not null default '',
  attachment_path text,
  kind text not null default 'text' check (kind in ('text', 'voice', 'file')),
  reactions jsonb not null default '{}', -- { "<user id>": "🤎" }
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index on public.messages (client_id, created_at);
alter table public.messages enable row level security;
create policy "see" on public.messages for select using (public.can_see(client_id));
create policy "send" on public.messages for insert with check (sender_id = auth.uid() and public.can_see(client_id));
create policy "read and react" on public.messages for update using (public.can_see(client_id));
create or replace function public.only_read_at() returns trigger language plpgsql as $$
begin
  new.body := old.body; new.sender_id := old.sender_id; new.client_id := old.client_id;
  new.attachment_path := old.attachment_path; new.created_at := old.created_at; new.kind := old.kind;
  if old.sender_id = auth.uid() then new.read_at := old.read_at; end if;
  return new;
end $$;
create trigger only_read_at before update on public.messages for each row execute function public.only_read_at();

-- ---------------------------------------------------------------- phone notifications
create table public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  keys jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
create policy "own" on public.push_subscriptions for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.reminder_log (
  client_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  for_date date not null,
  sent_at timestamptz not null default now(),
  primary key (client_id, kind, for_date)
);
alter table public.reminder_log enable row level security; -- only the server touches this

-- ---------------------------------------------------------------- live updates for chat
alter publication supabase_realtime add table public.messages;

-- ---------------------------------------------------------------- file storage
insert into storage.buckets (id, name, public) values
  ('protocols', 'protocols', false),
  ('photos', 'photos', false),
  ('attachments', 'attachments', false),
  ('avatars', 'avatars', false)
on conflict do nothing;

-- Files live under <client id>/... so the same can_see rule applies.
create policy "read own or coached files" on storage.objects for select
  using (bucket_id in ('protocols', 'photos', 'attachments', 'avatars')
         and public.can_see(((storage.foldername(name))[1])::uuid));
create policy "upload own or coached files" on storage.objects for insert
  with check (bucket_id in ('protocols', 'photos', 'attachments', 'avatars')
         and public.can_see(((storage.foldername(name))[1])::uuid)
         and (bucket_id <> 'protocols' or public.is_coach()));
create policy "coach deletes files" on storage.objects for delete
  using (bucket_id in ('protocols', 'photos', 'attachments', 'avatars')
         and public.coaches(((storage.foldername(name))[1])::uuid));

-- ---------------------------------------------------------------- let signed-in users reach the tables (the rules above still decide what they see)
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- ---------------------------------------------------------------- 002: check-in schedules
-- Check-in schedules: weekly, fortnightly or every 4 weeks, counted from a start date
-- so a fortnight is always 14 days (no "week 1 and 3 of the month").
alter table public.profiles add column if not exists checkin_every int not null default 1 check (checkin_every in (1, 2, 4));
alter table public.profiles add column if not exists checkin_anchor date; -- any one due date in the sequence

create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_coach() then
    new.role := old.role;
    new.coach_id := old.coach_id;
    new.status := old.status;
    new.plan_name := old.plan_name;
    new.checkin_form_id := old.checkin_form_id;
    new.checkin_day := old.checkin_day;
    new.checkin_every := old.checkin_every;
    new.checkin_anchor := old.checkin_anchor;
    new.start_date := old.start_date;
    new.end_date := old.end_date;
    new.tags := old.tags;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- 003: workouts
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

-- ---------------------------------------------------------------- 004: nutrition
-- Nutrition: targets, recipe books, food logging. Plus a shared "library" file bucket.

-- Targets live on the client's profile. Clients can't change them.
alter table public.profiles add column if not exists track_food boolean not null default false;
alter table public.profiles add column if not exists kcal_target int;
alter table public.profiles add column if not exists protein_target int;
alter table public.profiles add column if not exists carbs_target int;
alter table public.profiles add column if not exists fat_target int;
alter table public.profiles add column if not exists fibre_target int;

create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_coach() then
    new.role := old.role;
    new.coach_id := old.coach_id;
    new.status := old.status;
    new.plan_name := old.plan_name;
    new.checkin_form_id := old.checkin_form_id;
    new.checkin_day := old.checkin_day;
    new.checkin_every := old.checkin_every;
    new.checkin_anchor := old.checkin_anchor;
    new.start_date := old.start_date;
    new.end_date := old.end_date;
    new.tags := old.tags;
    new.track_food := old.track_food;
    new.kcal_target := old.kcal_target;
    new.protein_target := old.protein_target;
    new.carbs_target := old.carbs_target;
    new.fat_target := old.fat_target;
    new.fibre_target := old.fibre_target;
  end if;
  return new;
end $$;

-- Who a library item is for: everyone, or clients with one tag.
create or replace function public.for_me(coach uuid, tag text) returns boolean
language sql stable security definer set search_path = public as $$
  select coach = auth.uid()
      or (coach = public.my_coach_id() and (tag is null or exists (select 1 from profiles where id = auth.uid() and tag = any(tags))));
$$;

create table if not exists public.recipe_books (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references public.profiles(id),
  title text not null,
  description text,
  colour text not null default 'petal',
  audience_tag text, -- null = everyone
  file_path text,    -- an uploaded PDF, in the library bucket
  position int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.recipe_books enable row level security;
drop policy if exists "coach manages" on public.recipe_books;
create policy "coach manages" on public.recipe_books for all using (coach_id = auth.uid()) with check (coach_id = auth.uid());
drop policy if exists "clients read theirs" on public.recipe_books;
create policy "clients read theirs" on public.recipe_books for select using (public.for_me(coach_id, audience_tag));

create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.recipe_books(id) on delete cascade,
  title text not null,
  serves int,
  kcal int, protein numeric, carbs numeric, fat numeric, fibre numeric, -- per serve
  ingredients text,
  method text,
  photo_path text,
  position int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.recipes enable row level security;
create or replace function public.can_see_book(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from recipe_books where id = b and public.for_me(coach_id, audience_tag));
$$;
drop policy if exists "coach manages" on public.recipes;
create policy "coach manages" on public.recipes for all
  using (exists (select 1 from public.recipe_books where id = book_id and coach_id = auth.uid()))
  with check (exists (select 1 from public.recipe_books where id = book_id and coach_id = auth.uid()));
drop policy if exists "clients read" on public.recipes;
create policy "clients read" on public.recipes for select using (public.can_see_book(book_id));

create table if not exists public.food_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  day date not null default current_date,
  meal text not null default 'Snacks',
  name text not null,
  brand text,
  barcode text,
  amount text, -- e.g. "150 g" or "1 serve"
  kcal numeric not null default 0, protein numeric not null default 0, carbs numeric not null default 0, fat numeric not null default 0, fibre numeric not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists food_logs_client_day on public.food_logs (client_id, day);
alter table public.food_logs enable row level security;
drop policy if exists "client manages own" on public.food_logs;
create policy "client manages own" on public.food_logs for all using (client_id = auth.uid()) with check (client_id = auth.uid());
drop policy if exists "coach reads" on public.food_logs;
create policy "coach reads" on public.food_logs for select using (public.coaches(client_id));

grant select, insert, update, delete on public.recipe_books, public.recipes, public.food_logs to authenticated;

-- Library bucket: files under <coach id>/..., readable by the coach and their clients.
insert into storage.buckets (id, name, public) values ('library', 'library', false) on conflict do nothing;
drop policy if exists "library read" on storage.objects;
create policy "library read" on storage.objects for select
  using (bucket_id = 'library' and ((storage.foldername(name))[1])::uuid in (auth.uid(), public.my_coach_id()));
drop policy if exists "library write" on storage.objects;
create policy "library write" on storage.objects for insert
  with check (bucket_id = 'library' and ((storage.foldername(name))[1])::uuid = auth.uid() and public.is_coach());
drop policy if exists "library delete" on storage.objects;
create policy "library delete" on storage.objects for delete
  using (bucket_id = 'library' and ((storage.foldername(name))[1])::uuid = auth.uid() and public.is_coach());
