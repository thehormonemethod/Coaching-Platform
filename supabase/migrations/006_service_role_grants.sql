-- Newer Supabase projects don't give the server key access to tables made in the SQL editor.
-- The app's server functions (add client, reset password, notifications, reminders) need it.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant all on functions to service_role;
