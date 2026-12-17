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
