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
  read_at timestamptz,
  reply_to uuid references public.messages(id) on delete set null -- the message this one answers
);
create index on public.messages (client_id, created_at);
create index messages_reply_to on public.messages (reply_to) where reply_to is not null;
alter table public.messages enable row level security;
create policy "see" on public.messages for select using (public.can_see(client_id));
create policy "send" on public.messages for insert with check (sender_id = auth.uid() and public.can_see(client_id));
create policy "read and react" on public.messages for update using (public.can_see(client_id));
create or replace function public.only_read_at() returns trigger language plpgsql as $$
begin
  new.body := old.body; new.sender_id := old.sender_id; new.client_id := old.client_id;
  new.attachment_path := old.attachment_path; new.created_at := old.created_at; new.kind := old.kind;
  if new.reply_to is not null then new.reply_to := old.reply_to; end if;
  if old.sender_id = auth.uid() then new.read_at := old.read_at; end if;
  return new;
end $$;
create trigger only_read_at before update on public.messages for each row execute function public.only_read_at();

-- The coach's own "come back to this" mark, one per client. Kept apart from messages so clients never see it.
create table public.unread_marks (
  client_id uuid primary key references public.profiles(id) on delete cascade,
  coach_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  message_id uuid not null references public.messages(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.unread_marks enable row level security;
create policy "coach only" on public.unread_marks for all
  using (coach_id = auth.uid()) with check (coach_id = auth.uid() and public.coaches(client_id));
revoke all on public.unread_marks from anon, authenticated;
grant select, insert, update, delete on public.unread_marks to authenticated;
grant all on public.unread_marks to service_role;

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

-- ---------------------------------------------------------------- 005: groups, challenges, resources
-- Groups and community, challenges, and the resource library.

-- kind: 'group' (members you choose), 'community' (all your clients), 'announcements' (all clients, only you post)
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references public.profiles(id),
  name text not null,
  kind text not null default 'group' check (kind in ('group', 'community', 'announcements')),
  colour text not null default 'plum',
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  last_read_at timestamptz,
  primary key (group_id, client_id)
);
create or replace function public.in_group(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from groups gr where gr.id = g and not gr.archived and (
      gr.coach_id = auth.uid()
      or (gr.coach_id = public.my_coach_id() and (gr.kind <> 'group' or exists (select 1 from group_members m where m.group_id = g and m.client_id = auth.uid())))
    ));
$$;
create or replace function public.can_post(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.in_group(g) and (public.is_coach() or exists (select 1 from groups where id = g and kind <> 'announcements'));
$$;
alter table public.groups enable row level security;
drop policy if exists "coach manages" on public.groups;
create policy "coach manages" on public.groups for all using (coach_id = auth.uid()) with check (coach_id = auth.uid());
drop policy if exists "members read" on public.groups;
create policy "members read" on public.groups for select using (public.in_group(id));
alter table public.group_members enable row level security;
drop policy if exists "coach manages" on public.group_members;
create policy "coach manages" on public.group_members for all
  using (exists (select 1 from public.groups where id = group_id and coach_id = auth.uid()))
  with check (exists (select 1 from public.groups where id = group_id and coach_id = auth.uid()) and public.coaches(client_id));
drop policy if exists "members read" on public.group_members;
create policy "members read" on public.group_members for select using (public.in_group(group_id));

-- Posts: kind 'feed' (posts with likes) or 'chat' (group chat)
create table if not exists public.group_posts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null default 'chat' check (kind in ('feed', 'chat')),
  body text not null default '',
  attachment_path text,
  pinned boolean not null default false,
  likes uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists group_posts_group on public.group_posts (group_id, created_at);
alter table public.group_posts enable row level security;
drop policy if exists "members read" on public.group_posts;
create policy "members read" on public.group_posts for select using (public.in_group(group_id));
drop policy if exists "members post" on public.group_posts;
create policy "members post" on public.group_posts for insert with check (author_id = auth.uid() and public.can_post(group_id) and (pinned = false or public.is_coach()));
drop policy if exists "author or coach edits" on public.group_posts;
create policy "author or coach edits" on public.group_posts for update using (public.in_group(group_id));
drop policy if exists "author or coach deletes" on public.group_posts;
create policy "author or coach deletes" on public.group_posts for delete using (author_id = auth.uid() or exists (select 1 from public.groups where id = group_id and coach_id = auth.uid()));

-- Members may only like or unlike (change likes); only the coach can pin; authors can edit their own text.
create or replace function public.guard_post() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from groups where id = old.group_id and coach_id = auth.uid()) then
    new.pinned := old.pinned;
    new.group_id := old.group_id;
    new.author_id := old.author_id;
    new.kind := old.kind;
    if old.author_id <> auth.uid() then
      new.body := old.body;
      new.attachment_path := old.attachment_path;
      -- likes: only add or remove yourself
      if not (new.likes @> (array_remove(old.likes, auth.uid())) and array_remove(new.likes, auth.uid()) <@ old.likes) then
        new.likes := old.likes;
      end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_post on public.group_posts;
create trigger guard_post before update on public.group_posts for each row execute function public.guard_post();

-- Challenges inside a group: tick off each day, with a leaderboard
create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  title text not null,
  description text,
  start_date date not null default current_date,
  end_date date not null,
  created_at timestamptz not null default now()
);
create table if not exists public.challenge_ticks (
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  client_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  day date not null default current_date,
  primary key (challenge_id, client_id, day)
);
alter table public.challenges enable row level security;
drop policy if exists "members read" on public.challenges;
create policy "members read" on public.challenges for select using (public.in_group(group_id));
drop policy if exists "coach manages" on public.challenges;
create policy "coach manages" on public.challenges for all
  using (exists (select 1 from public.groups where id = group_id and coach_id = auth.uid()))
  with check (exists (select 1 from public.groups where id = group_id and coach_id = auth.uid()));
alter table public.challenge_ticks enable row level security;
drop policy if exists "members read" on public.challenge_ticks;
create policy "members read" on public.challenge_ticks for select using (exists (select 1 from public.challenges c where c.id = challenge_id and public.in_group(c.group_id)));
drop policy if exists "tick own" on public.challenge_ticks;
create policy "tick own" on public.challenge_ticks for insert with check (client_id = auth.uid() and exists (select 1 from public.challenges c where c.id = challenge_id and public.in_group(c.group_id)));
drop policy if exists "untick own" on public.challenge_ticks;
create policy "untick own" on public.challenge_ticks for delete using (client_id = auth.uid());

-- Group members can see each other's name and photo (for posts and the leaderboard)
create or replace function public.shares_group(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from groups g where g.coach_id = public.my_coach_id() and not g.archived and public.in_group(g.id)
      and (g.kind = 'community' or (g.kind = 'group' and exists (select 1 from group_members m where m.group_id = g.id and m.client_id = other))));
$$;
create or replace view public.member_names with (security_barrier = true) as
  select id, full_name, avatar_path from public.profiles
  where id = auth.uid() or public.coaches(id) or id = public.my_coach_id() or (coach_id = public.my_coach_id() and public.shares_group(id));
grant select on public.member_names to authenticated;

-- Resource library: videos, links, PDFs and audio
create table if not exists public.resources (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references public.profiles(id),
  title text not null,
  category text not null default 'App tutorials',
  kind text not null default 'video' check (kind in ('video', 'link', 'pdf', 'audio')),
  url text,
  file_path text, -- in the library bucket
  description text,
  duration text,
  audience_tag text, -- null = everyone
  position int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.resources enable row level security;
drop policy if exists "coach manages" on public.resources;
create policy "coach manages" on public.resources for all using (coach_id = auth.uid()) with check (coach_id = auth.uid());
drop policy if exists "clients read theirs" on public.resources;
create policy "clients read theirs" on public.resources for select using (public.for_me(coach_id, audience_tag));

grant select, insert, update, delete on public.groups, public.group_members, public.group_posts, public.challenges, public.challenge_ticks, public.resources to authenticated;

-- Group chat updates live
do $$ begin
  alter publication supabase_realtime add table public.group_posts;
exception when others then null; end $$;

-- ---------------------------------------------------------------- 006: server key access
-- Newer Supabase projects don't give the server key access to tables made in the SQL editor.
-- The app's server functions (add client, reset password, notifications, reminders) need it.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant all on functions to service_role;
-- ---------------------------------------------------------------- onboarding: packages, invites, intake forms
-- Intake forms are check-in forms marked as intake. Their answers are saved as check-ins with kind 'intake',
-- so they never count towards the check-in schedule.
alter table public.checkin_forms add column if not exists kind text not null default 'checkin' check (kind in ('checkin', 'intake'));
alter table public.checkins add column if not exists kind text not null default 'checkin' check (kind in ('checkin', 'intake'));
alter table public.profiles add column if not exists intake_form_ids uuid[] not null default '{}';

create table if not exists public.packages (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references public.profiles(id),
  name text not null,
  description text,
  price_label text,                 -- e.g. "$87.50 a week"
  stripe_price_id text,             -- price_...
  tags text[] not null default '{}',
  group_ids uuid[] not null default '{}',
  checkin_every int not null default 2 check (checkin_every in (1, 2, 4)),
  first_checkin_days int not null default 14 check (first_checkin_days between 1 and 60),
  checkin_form_id uuid references public.checkin_forms(id) on delete set null,
  intake_form_ids uuid[] not null default '{}',
  habits text[] not null default '{}',
  welcome_message text,
  email_included text[] not null default '{}',
  email_terms text[] not null default '{}',
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.packages enable row level security;
drop policy if exists "coach manages" on public.packages;
create policy "coach manages" on public.packages for all using (coach_id = auth.uid()) with check (coach_id = auth.uid());

create table if not exists public.invites (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references public.profiles(id),
  package_id uuid references public.packages(id) on delete set null,
  full_name text not null,
  email text not null,
  token text not null,
  status text not null default 'sent' check (status in ('sent', 'paid', 'set_up', 'cancelled', 'failed')),
  error text,
  stripe_customer_id text,
  stripe_subscription_id text,
  client_id uuid references public.profiles(id) on delete set null,
  login_token text,
  sent_at timestamptz not null default now(),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.invites enable row level security;
drop policy if exists "coach sees" on public.invites;
create policy "coach sees" on public.invites for select using (coach_id = auth.uid());
drop policy if exists "coach updates" on public.invites;
create policy "coach updates" on public.invites for update using (coach_id = auth.uid());

grant all on public.packages, public.invites to authenticated, service_role;

-- Clients can't change their own intake forms list
create or replace function public.protect_intake() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_coach() then
    new.intake_form_ids := old.intake_form_ids;
  end if;
  return new;
end $$;
drop trigger if exists protect_intake on public.profiles;
create trigger protect_intake before update on public.profiles for each row execute function public.protect_intake();


-- 008: client agreement, signed before paying
alter table public.packages add column if not exists agreement text;
alter table public.invites add column if not exists signed_name text;
alter table public.invites add column if not exists signed_at timestamptz;
alter table public.invites add column if not exists signed_ip text;
alter table public.invites add column if not exists agreement_text text;
alter table public.invites add column if not exists share_consent boolean not null default false;
-- Weekly weigh-ins: a third kind of form and check-in, next to 'checkin' and 'intake'.
alter table public.checkin_forms drop constraint if exists checkin_forms_kind_check;
alter table public.checkin_forms add constraint checkin_forms_kind_check check (kind in ('checkin', 'intake', 'weighin'));
alter table public.checkins drop constraint if exists checkins_kind_check;
alter table public.checkins add constraint checkins_kind_check check (kind in ('checkin', 'intake', 'weighin'));

-- ---------------------------------------------------------------- 010 nutrition plans
-- Nutrition: richer recipes, rest-day targets and focus notes, and each client's planned week.

-- Recipes: which meals they suit, tags, time and a video link
alter table public.recipes add column if not exists meals text[] not null default '{}';
alter table public.recipes add column if not exists tags text[] not null default '{}';
alter table public.recipes add column if not exists minutes int;
alter table public.recipes add column if not exists video_url text;

-- Targets: the existing targets are for training days. Rest-day targets are optional.
alter table public.profiles add column if not exists rest_targets jsonb; -- { kcal, protein, carbs, fat, fibre } or null
alter table public.profiles add column if not exists nutrition_notes text; -- the coach's focus notes, shown to the client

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
    new.rest_targets := old.rest_targets;
    new.nutrition_notes := old.nutrition_notes;
  end if;
  return new;
end $$;

-- A client's planned meals: one recipe per row, on a day and meal
create table if not exists public.meal_plan_items (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  day date not null,
  meal text not null,
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  servings numeric not null default 1,
  created_at timestamptz not null default now()
);
create index if not exists meal_plan_items_client_day on public.meal_plan_items (client_id, day);
alter table public.meal_plan_items enable row level security;
drop policy if exists "client manages own" on public.meal_plan_items;
create policy "client manages own" on public.meal_plan_items for all using (client_id = auth.uid()) with check (client_id = auth.uid());
drop policy if exists "coach reads" on public.meal_plan_items;
create policy "coach reads" on public.meal_plan_items for select using (public.coaches(client_id));
grant select, insert, update, delete on public.meal_plan_items to authenticated;

-- ================================================================ 011 protocol builder
-- Protocol builder: protocols made from blocks (as well as uploaded files), phases with drafts,
-- your reusable templates and supplement library, and the client's daily ticks.

alter table public.protocols add column if not exists blocks jsonb;           -- null for an uploaded file
alter table public.protocols add column if not exists status text not null default 'live'; -- 'draft' (only you see it) or 'live'
alter table public.protocols add column if not exists starts_on date;
alter table public.protocols add column if not exists length_label text;      -- e.g. "30 days", "Days 31 to 90"
alter table public.protocols drop constraint if exists protocols_status_check;
alter table public.protocols add constraint protocols_status_check check (status in ('draft', 'live'));

-- Clients only ever see live protocols. You see drafts too.
drop policy if exists "see" on public.protocols;
create policy "see" on public.protocols for select
  using (public.coaches(client_id) or (client_id = auth.uid() and status = 'live'));

create table if not exists public.protocol_templates (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  length_label text,
  blocks jsonb not null default '[]',
  created_at timestamptz not null default now()
);
alter table public.protocol_templates enable row level security;
drop policy if exists "coach manages" on public.protocol_templates;
create policy "coach manages" on public.protocol_templates for all
  using (coach_id = auth.uid()) with check (coach_id = auth.uid() and public.is_coach());

create table if not exists public.supplements (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  times text not null default 'm',  -- letters: m morning, l lunch, d dinner, b before bed
  how text,
  link text,
  created_at timestamptz not null default now(),
  unique (coach_id, name)
);
alter table public.supplements enable row level security;
drop policy if exists "coach manages" on public.supplements;
create policy "coach manages" on public.supplements for all
  using (coach_id = auth.uid()) with check (coach_id = auth.uid() and public.is_coach());

create table if not exists public.protocol_ticks (
  client_id uuid not null references public.profiles(id) on delete cascade,
  protocol_id uuid not null references public.protocols(id) on delete cascade,
  day date not null,
  item text not null,
  created_at timestamptz not null default now(),
  primary key (client_id, protocol_id, day, item)
);
alter table public.protocol_ticks enable row level security;
drop policy if exists "see" on public.protocol_ticks;
create policy "see" on public.protocol_ticks for select using (public.can_see(client_id));
drop policy if exists "client ticks" on public.protocol_ticks;
create policy "client ticks" on public.protocol_ticks for all using (client_id = auth.uid()) with check (client_id = auth.uid());

grant select, insert, update, delete on public.protocol_templates, public.supplements, public.protocol_ticks to authenticated;
grant all on public.protocol_templates, public.supplements, public.protocol_ticks to service_role;

-- ---------------------------------------------------------------- 012: cycle tracker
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

-- 013 workouts v2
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

-- ---------------------------------------------------------------- quiet setup (014)
alter table public.invites add column if not exists welcome_sent_at timestamptz;
-- Everyone already set up has had their welcome email.
update public.invites set welcome_sent_at = coalesce(paid_at, created_at) where status = 'set_up' and welcome_sent_at is null;

-- ---------------------------------------------------------------- community, lab results and wearables (015)
-- Safe to run more than once.

-- Community: a description for the About panel, photos, polls, comments and replies
alter table public.groups add column if not exists description text;
alter table public.group_posts add column if not exists poll text[];

create or replace function public.post_group(p uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select group_id from group_posts where id = p;
$$;

create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.group_posts(id) on delete cascade,
  parent_id uuid references public.post_comments(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null,
  likes uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists post_comments_post on public.post_comments (post_id, created_at);
alter table public.post_comments enable row level security;
drop policy if exists "members read" on public.post_comments;
create policy "members read" on public.post_comments for select using (public.in_group(public.post_group(post_id)));
drop policy if exists "members comment" on public.post_comments;
create policy "members comment" on public.post_comments for insert with check (author_id = auth.uid() and public.in_group(public.post_group(post_id)));
drop policy if exists "members like" on public.post_comments;
create policy "members like" on public.post_comments for update using (public.in_group(public.post_group(post_id)));
drop policy if exists "author or coach deletes" on public.post_comments;
create policy "author or coach deletes" on public.post_comments for delete using (
  author_id = auth.uid() or exists (select 1 from public.groups where id = public.post_group(post_id) and coach_id = auth.uid()));

-- Others may only add or remove their own like; authors may edit their own words.
create or replace function public.guard_comment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.post_id := old.post_id;
  new.parent_id := old.parent_id;
  new.author_id := old.author_id;
  if old.author_id <> auth.uid() then
    new.body := old.body;
    if not (new.likes @> (array_remove(old.likes, auth.uid())) and array_remove(new.likes, auth.uid()) <@ old.likes) then
      new.likes := old.likes;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_comment on public.post_comments;
create trigger guard_comment before update on public.post_comments for each row execute function public.guard_comment();

create table if not exists public.poll_votes (
  post_id uuid not null references public.group_posts(id) on delete cascade,
  voter_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  choice int not null,
  primary key (post_id, voter_id)
);
alter table public.poll_votes enable row level security;
drop policy if exists "members read" on public.poll_votes;
create policy "members read" on public.poll_votes for select using (public.in_group(public.post_group(post_id)));
drop policy if exists "vote own" on public.poll_votes;
create policy "vote own" on public.poll_votes for all
  using (voter_id = auth.uid())
  with check (voter_id = auth.uid() and public.in_group(public.post_group(post_id)));

grant select, insert, update, delete on public.post_comments, public.poll_votes to authenticated;
grant all on public.post_comments, public.poll_votes to service_role;

do $$ begin
  alter publication supabase_realtime add table public.post_comments;
exception when others then null; end $$;

-- Photos in groups live under <group id>/... and only members can see them.
insert into storage.buckets (id, name, public) values ('groups', 'groups', false) on conflict do nothing;
drop policy if exists "group photos read" on storage.objects;
create policy "group photos read" on storage.objects for select
  using (bucket_id = 'groups' and public.in_group(((storage.foldername(name))[1])::uuid));
drop policy if exists "group photos write" on storage.objects;
create policy "group photos write" on storage.objects for insert
  with check (bucket_id = 'groups' and public.can_post(((storage.foldername(name))[1])::uuid));

-- Lab results: one row per test, one row per marker, and your note per marker
create table if not exists public.lab_tests (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  tested_on date not null,
  lab text,
  summary text,
  shared boolean not null default true,
  pdf_path text, -- in the labs bucket
  created_at timestamptz not null default now()
);
create index if not exists lab_tests_client on public.lab_tests (client_id, tested_on);
create table if not exists public.lab_results (
  test_id uuid not null references public.lab_tests(id) on delete cascade,
  marker text not null,
  panel text not null default 'Other',
  unit text,
  value numeric not null,
  lo numeric,
  hi numeric,
  primary key (test_id, marker)
);
create table if not exists public.lab_notes (
  client_id uuid not null references public.profiles(id) on delete cascade,
  marker text not null,
  note text not null,
  updated_at timestamptz not null default now(),
  primary key (client_id, marker)
);
alter table public.lab_tests enable row level security;
alter table public.lab_results enable row level security;
alter table public.lab_notes enable row level security;
drop policy if exists "coach manages" on public.lab_tests;
create policy "coach manages" on public.lab_tests for all using (public.coaches(client_id)) with check (public.coaches(client_id));
drop policy if exists "client reads shared" on public.lab_tests;
create policy "client reads shared" on public.lab_tests for select using (client_id = auth.uid() and shared);
drop policy if exists "coach manages" on public.lab_results;
create policy "coach manages" on public.lab_results for all
  using (exists (select 1 from public.lab_tests t where t.id = test_id and public.coaches(t.client_id)))
  with check (exists (select 1 from public.lab_tests t where t.id = test_id and public.coaches(t.client_id)));
drop policy if exists "client reads shared" on public.lab_results;
create policy "client reads shared" on public.lab_results for select
  using (exists (select 1 from public.lab_tests t where t.id = test_id and t.client_id = auth.uid() and t.shared));
drop policy if exists "coach manages" on public.lab_notes;
create policy "coach manages" on public.lab_notes for all using (public.coaches(client_id)) with check (public.coaches(client_id));
drop policy if exists "client reads own" on public.lab_notes;
create policy "client reads own" on public.lab_notes for select using (client_id = auth.uid());
grant select, insert, update, delete on public.lab_tests, public.lab_results, public.lab_notes to authenticated;
grant all on public.lab_tests, public.lab_results, public.lab_notes to service_role;

-- Lab PDFs live under <client id>/... : the coach uploads, the client can open her own.
insert into storage.buckets (id, name, public) values ('labs', 'labs', false) on conflict do nothing;
drop policy if exists "labs read" on storage.objects;
create policy "labs read" on storage.objects for select
  using (bucket_id = 'labs' and public.can_see(((storage.foldername(name))[1])::uuid));
drop policy if exists "labs write" on storage.objects;
create policy "labs write" on storage.objects for insert
  with check (bucket_id = 'labs' and public.coaches(((storage.foldername(name))[1])::uuid));
drop policy if exists "labs delete" on storage.objects;
create policy "labs delete" on storage.objects for delete
  using (bucket_id = 'labs' and public.coaches(((storage.foldername(name))[1])::uuid));

-- Wearables: the connection (its keys are only ever read by the server) and one row per day
create table if not exists public.wearable_links (
  client_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null check (provider in ('oura', 'whoop', 'apple')),
  access_token text,
  refresh_token text,
  expires_at timestamptz,
  oauth_state text unique,
  pkce_verifier text,
  push_code text unique,
  connected_at timestamptz,
  last_sync_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  primary key (client_id, provider)
);
alter table public.wearable_links enable row level security;
drop policy if exists "see" on public.wearable_links;
create policy "see" on public.wearable_links for select using (public.can_see(client_id));
drop policy if exists "client disconnects" on public.wearable_links;
create policy "client disconnects" on public.wearable_links for delete using (client_id = auth.uid());
revoke all on public.wearable_links from authenticated;
grant select (client_id, provider, connected_at, last_sync_at, last_error) on public.wearable_links to authenticated;
grant delete on public.wearable_links to authenticated;
grant all on public.wearable_links to service_role;

create table if not exists public.wearable_days (
  client_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  source text not null,
  hrv numeric,
  resting_hr numeric,
  sleep_minutes int,
  deep_minutes int,
  sleep_score int,
  readiness int,
  steps int,
  active_minutes int,
  updated_at timestamptz not null default now(),
  primary key (client_id, day, source)
);
alter table public.wearable_days enable row level security;
drop policy if exists "see" on public.wearable_days;
create policy "see" on public.wearable_days for select using (public.can_see(client_id));
revoke all on public.wearable_days from authenticated;
grant select on public.wearable_days to authenticated;
grant all on public.wearable_days to service_role;

-- ---------------------------------------------------------------- notification bell
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null default '',
  url text not null default '/',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
drop policy if exists "see own" on public.notifications;
create policy "see own" on public.notifications for select using (user_id = auth.uid());
drop policy if exists "mark own read" on public.notifications;
create policy "mark own read" on public.notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Only the server writes notices. She can read hers and mark them read, nothing else.
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant all on public.notifications to service_role;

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

-- ---------------------------------------------------------------- calendar and call booking (019)

-- When the coach takes calls, and what kinds
create table if not exists public.booking_settings (
  coach_id uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  hours jsonb not null default '{}',   -- { "1": { "on": true, "from": 540, "to": 900 } } weekday (1 = Monday), minutes from midnight
  types jsonb not null default '[]',   -- [{ "id": "...", "name": "Coaching call", "minutes": 30, "about": "...", "on": true }]
  meet text not null default 'google' check (meet in ('google', 'phone')),
  gap_minutes int not null default 15 check (gap_minutes between 0 and 120),
  notice_hours int not null default 24 check (notice_hours between 0 and 336),
  ahead_days int not null default 21 check (ahead_days between 1 and 90),
  timezone text not null default 'Australia/Brisbane',
  updated_at timestamptz not null default now()
);
alter table public.booking_settings enable row level security;
drop policy if exists "coach manages own" on public.booking_settings;
create policy "coach manages own" on public.booking_settings for all
  using (coach_id = auth.uid() and public.is_coach()) with check (coach_id = auth.uid() and public.is_coach());
revoke all on public.booking_settings from anon, authenticated;
grant select, insert, update on public.booking_settings to authenticated;
grant all on public.booking_settings to service_role;

-- The Google Calendar connection. Its keys are only ever read by the server.
create table if not exists public.google_links (
  coach_id uuid primary key references public.profiles(id) on delete cascade,
  access_token text,
  refresh_token text,
  expires_at timestamptz,
  oauth_state text unique,
  oauth_started_at timestamptz,
  pkce_verifier text,
  account text, -- a fingerprint of which Google account this is
  hidden_calendars text[] not null default '{}', -- calendars she has unticked: not shown, and they don't block bookings
  connected_at timestamptz,
  last_error text
);
alter table public.google_links enable row level security;
revoke all on public.google_links from anon, authenticated;
grant all on public.google_links to service_role;

-- An invite to book one call. It shows as a message in her chat with a "Pick a time" button.
create table if not exists public.call_invites (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  message_id uuid references public.messages(id) on delete set null,
  status text not null default 'open' check (status in ('open', 'booked', 'closed')),
  created_at timestamptz not null default now()
);
create index if not exists call_invites_client on public.call_invites (client_id, created_at desc);
alter table public.call_invites enable row level security;
drop policy if exists "see" on public.call_invites;
create policy "see" on public.call_invites for select using (client_id = auth.uid() or coach_id = auth.uid());
revoke all on public.call_invites from anon, authenticated;
grant select on public.call_invites to authenticated;
grant all on public.call_invites to service_role;

create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  invite_id uuid references public.call_invites(id) on delete set null,
  coach_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  type_name text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  note text not null default '',
  meet text not null default 'google' check (meet in ('google', 'phone')),
  meet_url text,
  google_event_id text,
  google_account text, -- which Google account that event is in
  status text not null default 'booked' check (status in ('booked', 'cancelled')),
  day_reminder_at timestamptz,
  soon_reminder_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists calls_coach on public.calls (coach_id, starts_at);
create index if not exists calls_client on public.calls (client_id, starts_at);
create unique index if not exists calls_one_per_invite on public.calls (invite_id) where status = 'booked';
alter table public.calls enable row level security;
drop policy if exists "see" on public.calls;
create policy "see" on public.calls for select using (client_id = auth.uid() or coach_id = auth.uid());
revoke all on public.calls from anon, authenticated;
grant select on public.calls to authenticated;
grant all on public.calls to service_role;

-- Two clients can never hold the same time, even if they press Book at the same moment.
create or replace function public.no_double_booking() returns trigger language plpgsql set search_path = public as $$
begin
  if new.status <> 'booked' then return new; end if;
  perform pg_advisory_xact_lock(hashtext(new.coach_id::text));
  if exists (select 1 from calls where coach_id = new.coach_id and status = 'booked' and id <> new.id
             and starts_at < new.ends_at and ends_at > new.starts_at) then
    raise exception 'time_taken';
  end if;
  return new;
end $$;
drop trigger if exists no_double_booking on public.calls;
create trigger no_double_booking before insert or update of starts_at, ends_at, status on public.calls
  for each row execute function public.no_double_booking();

-- ---------------------------------------------------------------- 021: health appraisal. Paste into Supabase > SQL Editor > New query, then press Run. Safe to run more than once.
-- Clients answer the whole questionnaire when they start, then again every few weeks (8 unless you change it).

-- When she's asked to do it. appraisal_from is empty for anyone not doing them, so nobody you already coach is asked until you send it.
alter table public.profiles add column if not exists appraisal_from timestamptz;
alter table public.profiles alter column appraisal_from set default now();
alter table public.profiles add column if not exists appraisal_every int not null default 8 check (appraisal_every between 1 and 52);

create table if not exists public.appraisals (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  has_period boolean not null default true,
  answers jsonb not null default '{}', -- { "1A": [0, 4, null, ...] } in the order of src/lib/appraisalQuestions.ts
  started_at timestamptz not null default now(),
  submitted_at timestamptz -- empty while she's still filling it in
);
create index if not exists appraisals_client on public.appraisals (client_id, submitted_at desc);
create unique index if not exists appraisals_one_open on public.appraisals (client_id) where submitted_at is null;

alter table public.appraisals enable row level security;
drop policy if exists "see" on public.appraisals;
create policy "see" on public.appraisals for select using (public.can_see(client_id));
drop policy if exists "start own" on public.appraisals;
create policy "start own" on public.appraisals for insert with check (client_id = auth.uid() and submitted_at is null);
-- Once it's sent it can't be changed.
drop policy if exists "fill in own" on public.appraisals;
create policy "fill in own" on public.appraisals for update using (client_id = auth.uid() and submitted_at is null) with check (client_id = auth.uid());

revoke all on public.appraisals from anon, authenticated;
grant select, insert on public.appraisals to authenticated;
grant update (has_period, answers, submitted_at) on public.appraisals to authenticated;
grant all on public.appraisals to service_role;

-- The time it was sent always comes from the server, never her phone's clock.
create or replace function public.stamp_appraisal() returns trigger language plpgsql set search_path = public as $$
begin
  if new.submitted_at is not null and old.submitted_at is null then new.submitted_at := now(); end if;
  return new;
end $$;
drop trigger if exists stamp_appraisal on public.appraisals;
create trigger stamp_appraisal before update on public.appraisals for each row execute function public.stamp_appraisal();

-- Only you can change when she's asked.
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
    new.rest_targets := old.rest_targets;
    new.nutrition_notes := old.nutrition_notes;
    new.appraisal_from := old.appraisal_from;
    new.appraisal_every := old.appraisal_every;
  end if;
  return new;
end $$;
