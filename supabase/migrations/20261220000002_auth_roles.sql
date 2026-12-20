-- Sign-in, roles and the network model.
--
-- * Networks: a franchise group (organization) owns one or more workshops
--   (outlets). Group-level members (head office) get a role in every outlet
--   of the group without being added to each one.
-- * Roles: what each role can read and write inside an outlet is enforced
--   here, per table, not only in the app.
-- * Invites: owners and managers invite staff by phone or email; the invite
--   turns into a membership the first time that person signs in.
-- * Master vehicle record: every vehicle row links to one vehicle identity
--   (by VIN, or by registration number until the VIN is captured). An outlet
--   that has a vehicle on its books can read that vehicle's service history
--   (job cards, work and parts lines, status history) from every outlet in the
--   same network. Prices on bills, payments, estimates and customer contact
--   details stay private to each outlet.

-- ---------------------------------------------------------------------------
-- Networks (franchise groups)
-- ---------------------------------------------------------------------------
create table public.organizations (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  name        text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger organizations_updated_at before update on public.organizations
  for each row execute function public.set_updated_at();

alter table public.workshops add column organization_id uuid references public.organizations (id) on delete set null;
create index workshops_organization_idx on public.workshops (organization_id);

-- Head-office members. Only owner, manager and viewer make sense at group level.
create table public.organization_members (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  role            public.member_role not null check (role in ('owner', 'manager', 'viewer')),
  created_at      timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index organization_members_user_idx on public.organization_members (user_id);

alter table public.workshop_members add column display_name text;

-- ---------------------------------------------------------------------------
-- Effective role in an outlet: a direct outlet membership wins; otherwise the
-- group role applies. The existing helpers are redefined on top of it, so
-- every policy that already calls them picks up group members too.
-- ---------------------------------------------------------------------------
create or replace function public.workshop_role(ws uuid)
returns public.member_role
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select m.role from public.workshop_members m
      where m.workshop_id = ws and m.user_id = (select auth.uid())),
    (select om.role from public.workshops w
       join public.organization_members om on om.organization_id = w.organization_id
      where w.id = ws and om.user_id = (select auth.uid()))
  );
$$;

create or replace function public.is_workshop_member(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.workshop_role(ws) is not null;
$$;

create or replace function public.has_workshop_role(ws uuid, roles public.member_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.workshop_role(ws) = any (roles), false);
$$;

create or replace function public.is_organization_member(org uuid, roles public.member_role[] default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members om
    where om.organization_id = org
      and om.user_id = (select auth.uid())
      and (roles is null or om.role = any (roles))
  );
$$;

-- Technicians see only job cards they are assigned to (through their
-- employee record, which an invite links to their login).
create or replace function public.is_assigned_technician(job uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.job_card_technicians t
    join public.employees e on e.id = t.employee_id
    where t.job_card_id = job
      and e.user_id = (select auth.uid())
      and e.is_active
  );
$$;

-- ---------------------------------------------------------------------------
-- Master vehicle record
-- ---------------------------------------------------------------------------
create table public.vehicle_identities (
  id               uuid primary key default gen_random_uuid(),
  vin              text unique check (vin is null or public.vin_is_well_formed(vin)),
  registration_no  text not null check (registration_no ~ '^[A-Z0-9]+$'),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
-- Until a VIN is known, the registration number identifies the car.
create unique index vehicle_identities_reg_without_vin_key on public.vehicle_identities (registration_no) where vin is null;
create index vehicle_identities_reg_idx on public.vehicle_identities (registration_no);
create trigger vehicle_identities_updated_at before update on public.vehicle_identities
  for each row execute function public.set_updated_at();

alter table public.vehicles add column identity_id uuid references public.vehicle_identities (id);
create index vehicles_identity_idx on public.vehicles (identity_id);

-- Find (or create) the identity for a VIN / registration pair. When a VIN is
-- captured for a car that was known only by its plate, the plate-only identity
-- takes the VIN, or is merged into the identity that already has it.
create or replace function public.resolve_vehicle_identity(p_vin text, p_reg text, p_self uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  by_vin uuid;
  by_reg uuid;
begin
  select id into by_reg from public.vehicle_identities where vin is null and registration_no = p_reg;
  if p_vin is null then
    if by_reg is null then
      -- Plate already belongs to a car with a known VIN: same car.
      select id into by_reg from public.vehicle_identities where registration_no = p_reg order by created_at limit 1;
    end if;
    if by_reg is null then
      insert into public.vehicle_identities (registration_no) values (p_reg) returning id into by_reg;
    end if;
    return by_reg;
  end if;

  select id into by_vin from public.vehicle_identities where vin = p_vin;
  if by_vin is null and by_reg is not null then
    update public.vehicle_identities set vin = p_vin where id = by_reg;
    return by_reg;
  end if;
  if by_vin is null then
    insert into public.vehicle_identities (vin, registration_no) values (p_vin, p_reg) returning id into by_vin;
    return by_vin;
  end if;
  if by_reg is not null and by_reg <> by_vin then
    -- Other outlets' rows follow; the plate-only identity is removed once
    -- nothing points at it (vehicles_drop_orphan_identity).
    update public.vehicles set identity_id = by_vin where identity_id = by_reg and id <> p_self;
  end if;
  update public.vehicle_identities set registration_no = p_reg where id = by_vin and registration_no <> p_reg;
  return by_vin;
end;
$$;
revoke all on function public.resolve_vehicle_identity(text, text, uuid) from public, anon, authenticated;

create or replace function public.vehicles_link_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.identity_id is null
     or old.vin is distinct from new.vin
     or old.registration_no is distinct from new.registration_no then
    new.identity_id := public.resolve_vehicle_identity(new.vin, new.registration_no, new.id);
  end if;
  return new;
end;
$$;
create trigger vehicles_link_identity before insert or update of vin, registration_no, identity_id on public.vehicles
  for each row execute function public.vehicles_link_identity();

create or replace function public.vehicles_drop_orphan_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.identity_id is not null then
    delete from public.vehicle_identities i
    where i.id = old.identity_id
      and not exists (select 1 from public.vehicles v where v.identity_id = i.id);
  end if;
  return null;
end;
$$;
create trigger vehicles_drop_orphan_identity after update on public.vehicles
  for each row when (old.identity_id is distinct from new.identity_id) execute function public.vehicles_drop_orphan_identity();

-- Backfill identities for vehicles that already exist (e.g. the OKMechanic import).
update public.vehicles set identity_id = null where identity_id is null;

-- Network history: may the current user read records of this vehicle row?
-- True when the user's own outlet (any office role) has a vehicle row for the
-- same identity, and both outlets are in the same network.
create or replace function public.can_read_network_history(veh uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.vehicles target
    join public.workshops tw on tw.id = target.workshop_id
    join public.vehicles mine on mine.identity_id = target.identity_id
    join public.workshops mw on mw.id = mine.workshop_id
    where target.id = veh
      and tw.organization_id is not null
      and mw.organization_id = tw.organization_id
      and public.has_workshop_role(mine.workshop_id,
            array['owner','manager','advisor','accounts','viewer']::public.member_role[])
  );
$$;

-- ---------------------------------------------------------------------------
-- Invites
-- ---------------------------------------------------------------------------
create table public.workshop_invites (
  id            uuid primary key default gen_random_uuid(),
  workshop_id   uuid not null references public.workshops (id) on delete cascade,
  phone         text check (phone is null or phone ~ '^[6-9][0-9]{9}$'),
  email         extensions.citext,
  role          public.member_role not null,
  display_name  text,
  employee_id   uuid,  -- links the login to the staff record (needed for technician assignments)
  invited_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  accepted_at   timestamptz,
  accepted_by   uuid references auth.users (id) on delete set null,
  check (phone is not null or email is not null),
  foreign key (employee_id, workshop_id) references public.employees (id, workshop_id) on delete set null (employee_id)
);
create index workshop_invites_phone_idx on public.workshop_invites (phone) where accepted_at is null;
create index workshop_invites_email_idx on public.workshop_invites (email) where accepted_at is null;

-- Called by the app right after sign-in: turns open invites that match the
-- signed-in phone or email into memberships. Returns how many were accepted.
create or replace function public.accept_workshop_invites()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  u_email text;
  u_phone text;
  inv record;
  n integer := 0;
begin
  if uid is null then
    return 0;
  end if;
  select lower(u.email), right(regexp_replace(coalesce(u.phone, ''), '[^0-9]', '', 'g'), 10)
    into u_email, u_phone
    from auth.users u where u.id = uid;

  for inv in
    select * from public.workshop_invites i
    where i.accepted_at is null
      and ((u_phone <> '' and i.phone = u_phone) or (u_email is not null and i.email = u_email))
    order by i.created_at
  loop
    insert into public.workshop_members (workshop_id, user_id, role, display_name)
    values (inv.workshop_id, uid, inv.role, inv.display_name)
    on conflict (workshop_id, user_id) do update
      set role = excluded.role,
          display_name = coalesce(excluded.display_name, public.workshop_members.display_name);
    if inv.employee_id is not null then
      update public.employees set user_id = uid where id = inv.employee_id and workshop_id = inv.workshop_id;
    end if;
    update public.workshop_invites set accepted_at = now(), accepted_by = uid where id = inv.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Team list with each member's sign-in phone/email (auth.users isn't readable
-- by the app). Only members of the outlet get rows back.
create or replace function public.list_workshop_members(ws uuid)
returns table (user_id uuid, role public.member_role, display_name text, email text, phone text, joined_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id, m.role, m.display_name, u.email::text, u.phone::text, m.created_at
  from public.workshop_members m
  join auth.users u on u.id = m.user_id
  where m.workshop_id = ws and public.is_workshop_member(ws)
  order by m.created_at;
$$;

-- Outlets the signed-in user can open, with their effective role in each.
create or replace function public.my_workshops()
returns table (workshop_id uuid, slug text, name text, organization_id uuid, organization_name text, role public.member_role)
language sql
stable
security definer
set search_path = ''
as $$
  select w.id, w.slug, w.name, w.organization_id, o.name, public.workshop_role(w.id)
  from public.workshops w
  left join public.organizations o on o.id = w.organization_id
  where w.is_active and public.workshop_role(w.id) is not null
  order by w.name;
$$;

-- An outlet must always keep at least one owner.
create or replace function public.workshop_members_keep_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner') then
    if exists (select 1 from public.workshops w where w.id = old.workshop_id)
       and not exists (
         select 1 from public.workshop_members m
         where m.workshop_id = old.workshop_id and m.role = 'owner' and m.user_id <> old.user_id
       ) then
      raise exception 'An outlet needs at least one owner. Add another owner first.'
        using errcode = 'check_violation';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;
create trigger workshop_members_keep_owner before update of role or delete on public.workshop_members
  for each row execute function public.workshop_members_keep_owner();

-- Technicians may update an assigned job card's status and notes, nothing else.
-- (due_amount is generated, so it is still null in a BEFORE trigger.)
create or replace function public.job_cards_technician_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.workshop_role(new.workshop_id) = 'technician' then
    if (to_jsonb(new) - array['status', 'internal_notes', 'updated_at', 'due_amount'])
       is distinct from (to_jsonb(old) - array['status', 'internal_notes', 'updated_at', 'due_amount']) then
      raise exception 'Technicians can only change the status and notes of a job card'
        using errcode = 'insufficient_privilege';
    end if;
    if new.status is distinct from old.status
       and new.status not in ('in_progress', 'on_hold', 'awaiting_parts', 'ready') then
      raise exception 'Technicians can set a job to in progress, on hold, awaiting parts or ready'
        using errcode = 'insufficient_privilege';
    end if;
  end if;
  return new;
end;
$$;
create trigger job_cards_technician_guard before update on public.job_cards
  for each row execute function public.job_cards_technician_guard();

revoke all on function public.workshop_role(uuid) from public, anon;
revoke all on function public.is_organization_member(uuid, public.member_role[]) from public, anon;
revoke all on function public.is_assigned_technician(uuid) from public, anon;
revoke all on function public.can_read_network_history(uuid) from public, anon;
revoke all on function public.accept_workshop_invites() from public, anon;
revoke all on function public.list_workshop_members(uuid) from public, anon;
revoke all on function public.my_workshops() from public, anon;
grant execute on function public.workshop_role(uuid) to authenticated, service_role;
grant execute on function public.is_organization_member(uuid, public.member_role[]) to authenticated, service_role;
grant execute on function public.is_assigned_technician(uuid) to authenticated, service_role;
grant execute on function public.can_read_network_history(uuid) to authenticated, service_role;
grant execute on function public.accept_workshop_invites() to authenticated;
grant execute on function public.list_workshop_members(uuid) to authenticated;
grant execute on function public.my_workshops() to authenticated;

-- ---------------------------------------------------------------------------
-- Policies. The foundation gave every member read/write on every tenant
-- table; replace that with per-role rules.
--
--   owner       everything, including team and outlet settings
--   manager     everything in the outlet; manages advisor/technician/accounts/viewer logins
--   advisor     customers, vehicles, job cards, estimates, approvals; collects payments
--   technician  only job cards assigned to them: read, and update status/notes
--   accounts    reads everything; invoices, payments, suppliers; job card amounts
--   viewer      reads everything, writes nothing
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'employees', 'suppliers', 'parts', 'part_fitments', 'labour_items',
    'customers', 'customer_consents', 'vehicles',
    'job_cards', 'job_card_technicians', 'job_card_lines',
    'estimates', 'estimate_lines', 'invoices', 'payments',
    'job_card_status_events', 'approvals'
  ] loop
    execute format('drop policy if exists "members read" on public.%I', t);
    execute format('drop policy if exists "members insert" on public.%I', t);
    execute format('drop policy if exists "members update" on public.%I', t);
    execute format('drop policy if exists "managers delete" on public.%I', t);
  end loop;
end;
$$;

-- Generates select/insert/update/delete policies from role lists.
create or replace function pg_temp.role_policies(
  tbl text, readers text, writers text, deleters text
) returns void
language plpgsql
as $$
begin
  if readers is not null then
    execute format('create policy "role read" on public.%I for select to authenticated using (public.has_workshop_role(workshop_id, %L::public.member_role[]))', tbl, readers);
  end if;
  if writers is not null then
    execute format('create policy "role insert" on public.%I for insert to authenticated with check (public.has_workshop_role(workshop_id, %L::public.member_role[]))', tbl, writers);
    execute format('create policy "role update" on public.%I for update to authenticated using (public.has_workshop_role(workshop_id, %L::public.member_role[])) with check (public.has_workshop_role(workshop_id, %L::public.member_role[]))', tbl, writers, writers);
  end if;
  if deleters is not null then
    execute format('create policy "role delete" on public.%I for delete to authenticated using (public.has_workshop_role(workshop_id, %L::public.member_role[]))', tbl, deleters);
  end if;
end;
$$;

--                           table                    read                                                    write                                   delete
select pg_temp.role_policies('employees',             '{owner,manager,advisor,technician,accounts,viewer}', '{owner,manager}',                      '{owner,manager}');
select pg_temp.role_policies('parts',                 '{owner,manager,advisor,technician,accounts,viewer}', '{owner,manager}',                      '{owner,manager}');
select pg_temp.role_policies('part_fitments',         '{owner,manager,advisor,technician,accounts,viewer}', '{owner,manager}',                      '{owner,manager}');
select pg_temp.role_policies('labour_items',          '{owner,manager,advisor,technician,accounts,viewer}', '{owner,manager}',                      '{owner,manager}');
select pg_temp.role_policies('suppliers',             '{owner,manager,advisor,accounts,viewer}',            '{owner,manager,accounts}',             '{owner,manager}');
select pg_temp.role_policies('customers',             '{owner,manager,advisor,accounts,viewer}',            '{owner,manager,advisor}',              '{owner,manager}');
select pg_temp.role_policies('customer_consents',     '{owner,manager,advisor,accounts,viewer}',            '{owner,manager,advisor}',              null);
select pg_temp.role_policies('vehicles',              '{owner,manager,advisor,accounts,viewer}',            '{owner,manager,advisor}',              '{owner,manager}');
select pg_temp.role_policies('job_cards',             '{owner,manager,advisor,accounts,viewer}',            '{owner,manager,advisor,accounts}',     '{owner,manager}');
select pg_temp.role_policies('job_card_technicians',  '{owner,manager,advisor,technician,accounts,viewer}', '{owner,manager,advisor}',              '{owner,manager,advisor}');
select pg_temp.role_policies('job_card_lines',        '{owner,manager,advisor,accounts,viewer}',            '{owner,manager,advisor,accounts}',     '{owner,manager,advisor,accounts}');
select pg_temp.role_policies('estimates',             '{owner,manager,advisor,accounts,viewer}',            '{owner,manager,advisor}',              '{owner,manager}');
select pg_temp.role_policies('estimate_lines',        '{owner,manager,advisor,accounts,viewer}',            '{owner,manager,advisor}',              '{owner,manager,advisor}');
select pg_temp.role_policies('invoices',              '{owner,manager,advisor,accounts,viewer}',            '{owner,manager,accounts}',             '{owner,manager}');
select pg_temp.role_policies('payments',              '{owner,manager,advisor,accounts,viewer}',            '{owner,manager,advisor,accounts}',     '{owner,manager}');
select pg_temp.role_policies('job_card_status_events','{owner,manager,advisor,accounts,viewer}',            null,                                   null);
select pg_temp.role_policies('approvals',             '{owner,manager,advisor,accounts,viewer}',            null,                                   null);
create policy "role insert" on public.approvals for insert to authenticated
  with check (public.has_workshop_role(workshop_id, '{owner,manager,advisor}'::public.member_role[]));

-- Technicians: their assigned job cards, the lines and status history on
-- them, and the vehicle being worked on. No customer details, no billing.
create policy "technician read assigned" on public.job_cards for select to authenticated
  using (public.has_workshop_role(workshop_id, '{technician}') and public.is_assigned_technician(id));
create policy "technician update assigned" on public.job_cards for update to authenticated
  using (public.has_workshop_role(workshop_id, '{technician}') and public.is_assigned_technician(id))
  with check (public.has_workshop_role(workshop_id, '{technician}') and public.is_assigned_technician(id));
create policy "technician read assigned" on public.job_card_lines for select to authenticated
  using (public.has_workshop_role(workshop_id, '{technician}') and public.is_assigned_technician(job_card_id));
create policy "technician read assigned" on public.job_card_status_events for select to authenticated
  using (public.has_workshop_role(workshop_id, '{technician}') and public.is_assigned_technician(job_card_id));
create policy "technician read assigned" on public.vehicles for select to authenticated
  using (
    public.has_workshop_role(workshop_id, '{technician}')
    and exists (select 1 from public.job_cards j where j.vehicle_id = vehicles.id and public.is_assigned_technician(j.id))
  );

-- Network history: other outlets' records of a vehicle this outlet also has.
create policy "network history" on public.vehicles for select to authenticated
  using (public.can_read_network_history(id));
create policy "network history" on public.job_cards for select to authenticated
  using (public.can_read_network_history(vehicle_id));
create policy "network history" on public.job_card_lines for select to authenticated
  using (exists (select 1 from public.job_cards j where j.id = job_card_lines.job_card_id and public.can_read_network_history(j.vehicle_id)));
create policy "network history" on public.job_card_status_events for select to authenticated
  using (exists (select 1 from public.job_cards j where j.id = job_card_status_events.job_card_id and public.can_read_network_history(j.vehicle_id)));

-- The master vehicle record is readable by anyone who can read a vehicle row
-- linked to it; it is written only by the trigger above.
alter table public.vehicle_identities enable row level security;
create policy "linked vehicles read" on public.vehicle_identities for select to authenticated
  using (exists (select 1 from public.vehicles v where v.identity_id = vehicle_identities.id));

-- Networks.
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
create policy "members read their network" on public.organizations for select to authenticated
  using (
    public.is_organization_member(id)
    or exists (select 1 from public.workshops w where w.organization_id = organizations.id and public.is_workshop_member(w.id))
  );
create policy "owners update their network" on public.organizations for update to authenticated
  using (public.is_organization_member(id, '{owner}')) with check (public.is_organization_member(id, '{owner}'));
create policy "members read network members" on public.organization_members for select to authenticated
  using (public.is_organization_member(organization_id));
create policy "owners manage network members" on public.organization_members for all to authenticated
  using (public.is_organization_member(organization_id, '{owner}'))
  with check (public.is_organization_member(organization_id, '{owner}'));

-- Team: owners manage everyone; managers manage the roles below them.
drop policy if exists "owners manage members" on public.workshop_members;
create policy "owners manage members" on public.workshop_members for all to authenticated
  using (public.has_workshop_role(workshop_id, '{owner}'))
  with check (public.has_workshop_role(workshop_id, '{owner}'));
create policy "managers manage staff" on public.workshop_members for all to authenticated
  using (public.has_workshop_role(workshop_id, '{manager}') and role in ('advisor', 'technician', 'accounts', 'viewer'))
  with check (public.has_workshop_role(workshop_id, '{manager}') and role in ('advisor', 'technician', 'accounts', 'viewer'));

alter table public.workshop_invites enable row level security;
create policy "owners manage invites" on public.workshop_invites for all to authenticated
  using (public.has_workshop_role(workshop_id, '{owner}'))
  with check (public.has_workshop_role(workshop_id, '{owner}'));
create policy "managers manage staff invites" on public.workshop_invites for all to authenticated
  using (public.has_workshop_role(workshop_id, '{manager}') and role in ('advisor', 'technician', 'accounts', 'viewer'))
  with check (public.has_workshop_role(workshop_id, '{manager}') and role in ('advisor', 'technician', 'accounts', 'viewer'));
