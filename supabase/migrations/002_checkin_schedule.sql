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
