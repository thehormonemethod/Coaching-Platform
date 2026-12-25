-- Quiet setup: add a client without emailing her, then send the welcome email later from her Settings.
alter table public.invites add column if not exists welcome_sent_at timestamptz;
-- Everyone already set up has had their welcome email.
update public.invites set welcome_sent_at = coalesce(paid_at, created_at) where status = 'set_up' and welcome_sent_at is null;
