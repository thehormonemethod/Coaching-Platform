-- 021: health appraisal. Paste into Supabase > SQL Editor > New query, then press Run. Safe to run more than once.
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
