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
