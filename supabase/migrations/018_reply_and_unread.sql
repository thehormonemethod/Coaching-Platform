-- 018: reply to a specific message, and let the coach mark a chat as unread.

-- Which message this one answers.
alter table public.messages add column if not exists reply_to uuid references public.messages(id) on delete set null;
create index if not exists messages_reply_to on public.messages (reply_to) where reply_to is not null;

-- A reply can't be pointed at a different message later (it can only be cleared, when the original is deleted).
create or replace function public.only_read_at() returns trigger language plpgsql as $$
begin
  new.body := old.body; new.sender_id := old.sender_id; new.client_id := old.client_id;
  new.attachment_path := old.attachment_path; new.created_at := old.created_at; new.kind := old.kind;
  if new.reply_to is not null then new.reply_to := old.reply_to; end if;
  if old.sender_id = auth.uid() then new.read_at := old.read_at; end if;
  return new;
end $$;

-- The coach's own "come back to this" mark, one per client. Kept apart from messages so clients never see it.
create table if not exists public.unread_marks (
  client_id uuid primary key references public.profiles(id) on delete cascade,
  coach_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  message_id uuid not null references public.messages(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.unread_marks enable row level security;
drop policy if exists "coach only" on public.unread_marks;
create policy "coach only" on public.unread_marks for all
  using (coach_id = auth.uid()) with check (coach_id = auth.uid() and public.coaches(client_id));
revoke all on public.unread_marks from anon, authenticated;
grant select, insert, update, delete on public.unread_marks to authenticated;
grant all on public.unread_marks to service_role;
