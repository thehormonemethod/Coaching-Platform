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
