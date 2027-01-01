-- 019: calendar and call booking. Clients can only book a call from an invite the coach sends them.
-- Safe to run more than once.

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
