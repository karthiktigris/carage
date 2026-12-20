-- Table privileges for the Supabase Data API roles.
--
-- Newer Supabase projects no longer grant privileges on new public tables to
-- the API roles automatically, so without this the API answers "permission
-- denied" even for the service role. Row-level security (see the rls
-- migration) still decides which rows a signed-in user can see.
--
-- anon gets nothing: every Carage screen that reads workshop data requires
-- sign-in. Grant it per table if a public page ever needs one.

grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public
  grant usage, select on sequences to authenticated, service_role;
