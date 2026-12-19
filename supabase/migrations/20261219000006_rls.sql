-- Row-level security. Each workshop sees only its own rows. Shared masters
-- (vehicle catalogue, insurers) are readable by any signed-in user and
-- written only by the service role (admin tooling, imports).

alter table public.workshops            enable row level security;
alter table public.workshop_members     enable row level security;
alter table public.vehicle_makes        enable row level security;
alter table public.vehicle_make_aliases enable row level security;
alter table public.vehicle_models       enable row level security;
alter table public.vehicle_model_aliases enable row level security;
alter table public.vehicle_variants     enable row level security;
alter table public.insurers             enable row level security;
alter table public.insurer_aliases      enable row level security;

-- Shared masters: read-only for signed-in users.
create policy "signed-in users read makes"          on public.vehicle_makes         for select to authenticated using (true);
create policy "signed-in users read make aliases"   on public.vehicle_make_aliases  for select to authenticated using (true);
create policy "signed-in users read models"         on public.vehicle_models        for select to authenticated using (true);
create policy "signed-in users read model aliases"  on public.vehicle_model_aliases for select to authenticated using (true);
create policy "signed-in users read variants"       on public.vehicle_variants      for select to authenticated using (true);
create policy "signed-in users read insurers"       on public.insurers              for select to authenticated using (true);
create policy "signed-in users read insurer aliases" on public.insurer_aliases      for select to authenticated using (true);

-- Workshops and membership.
create policy "members read their workshop" on public.workshops
  for select to authenticated using (public.is_workshop_member(id));
create policy "owners update their workshop" on public.workshops
  for update to authenticated
  using (public.has_workshop_role(id, array['owner']::public.member_role[]))
  with check (public.has_workshop_role(id, array['owner']::public.member_role[]));

create policy "members read co-members" on public.workshop_members
  for select to authenticated using (public.is_workshop_member(workshop_id));
create policy "owners manage members" on public.workshop_members
  for all to authenticated
  using (public.has_workshop_role(workshop_id, array['owner']::public.member_role[]))
  with check (public.has_workshop_role(workshop_id, array['owner']::public.member_role[]));

-- Tenant tables: members read and write; only owners and managers delete.
do $$
declare
  t text;
begin
  foreach t in array array[
    'employees', 'suppliers', 'parts', 'part_fitments', 'labour_items',
    'customers', 'customer_consents', 'vehicles',
    'job_cards', 'job_card_technicians', 'job_card_lines',
    'estimates', 'estimate_lines', 'invoices', 'payments'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "members read" on public.%I for select to authenticated using (public.is_workshop_member(workshop_id))', t);
    execute format(
      'create policy "members insert" on public.%I for insert to authenticated with check (public.is_workshop_member(workshop_id))', t);
    execute format(
      'create policy "members update" on public.%I for update to authenticated using (public.is_workshop_member(workshop_id)) with check (public.is_workshop_member(workshop_id))', t);
    execute format(
      'create policy "managers delete" on public.%I for delete to authenticated using (public.has_workshop_role(workshop_id, array[''owner'',''manager'']::public.member_role[]))', t);
  end loop;
end;
$$;

-- Logs are append-only for members.
alter table public.job_card_status_events enable row level security;
create policy "members read" on public.job_card_status_events
  for select to authenticated using (public.is_workshop_member(workshop_id));

alter table public.approvals enable row level security;
create policy "members read" on public.approvals
  for select to authenticated using (public.is_workshop_member(workshop_id));
create policy "members insert" on public.approvals
  for insert to authenticated with check (public.is_workshop_member(workshop_id));

-- Imports: written by the service role; owners and managers review issues.
alter table public.import_runs enable row level security;
create policy "managers read" on public.import_runs
  for select to authenticated
  using (public.has_workshop_role(workshop_id, array['owner','manager']::public.member_role[]));

alter table public.import_issues enable row level security;
create policy "managers read" on public.import_issues
  for select to authenticated
  using (public.has_workshop_role(workshop_id, array['owner','manager']::public.member_role[]));
create policy "managers resolve" on public.import_issues
  for update to authenticated
  using (public.has_workshop_role(workshop_id, array['owner','manager']::public.member_role[]))
  with check (public.has_workshop_role(workshop_id, array['owner','manager']::public.member_role[]));
