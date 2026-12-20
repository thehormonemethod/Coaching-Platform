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
