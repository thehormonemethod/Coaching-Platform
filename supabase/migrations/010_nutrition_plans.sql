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
