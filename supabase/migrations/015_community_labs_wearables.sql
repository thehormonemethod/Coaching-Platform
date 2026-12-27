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
