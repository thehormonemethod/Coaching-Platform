-- 020: the Claude connector (look only). Remembers which Claude account the coach has connected.
-- Running this is what switches the connector on. Safe to run more than once.
-- Only scrambled copies (hashes) of the keys are kept, and only the server can read this table.
create table if not exists public.claude_links (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.profiles(id) on delete cascade,
  client_id text not null,      -- the Claude app that asked
  redirect_uri text not null,
  resource text not null,       -- the address it was approved for, so a test link's key never opens the live site
  scope text not null,
  code_hash text unique,        -- one-time code, swapped for keys within 5 minutes
  code_challenge text,
  code_expires_at timestamptz,
  access_hash text unique,
  access_expires_at timestamptz,
  refresh_hash text unique,
  old_refresh_hash text unique,
  refreshed_at timestamptz,
  refresh_expires_at timestamptz,
  connected_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists claude_links_coach on public.claude_links (coach_id);
alter table public.claude_links enable row level security;
revoke all on public.claude_links from anon, authenticated;
grant all on public.claude_links to service_role;
