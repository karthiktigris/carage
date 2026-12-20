-- Role permissions, invites, networks and shared vehicle history.
-- Run after the migrations on a scratch database (see scripts/db/test.sh).
\set ON_ERROR_STOP on
begin;

-- Users: o = owner, m = manager, a = advisor, t = technician, c = accounts,
-- v = viewer (all at outlet 1); x = advisor at outlet 2 (same network);
-- z = advisor at outlet 3 (no network); h = head office owner; n = invitee.
insert into auth.users (id, email, phone) values
  ('00000000-0000-0000-0000-0000000000a1', 'o@example.test', null),
  ('00000000-0000-0000-0000-0000000000a2', 'm@example.test', null),
  ('00000000-0000-0000-0000-0000000000a3', 'a@example.test', null),
  ('00000000-0000-0000-0000-0000000000a4', null, '919800000004'),
  ('00000000-0000-0000-0000-0000000000a5', 'c@example.test', null),
  ('00000000-0000-0000-0000-0000000000a6', 'v@example.test', null),
  ('00000000-0000-0000-0000-0000000000a7', 'x@example.test', null),
  ('00000000-0000-0000-0000-0000000000a8', 'z@example.test', null),
  ('00000000-0000-0000-0000-0000000000a9', 'h@example.test', null),
  ('00000000-0000-0000-0000-0000000000aa', 'N@Example.test', null);

insert into public.organizations (id, slug, name) values ('90000000-0000-0000-0000-000000000001', 'net', 'Network');
insert into public.workshops (id, slug, name, organization_id) values
  ('10000000-0000-0000-0000-000000000001', 'outlet-1', 'Outlet 1', '90000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000002', 'outlet-2', 'Outlet 2', '90000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000003', 'outlet-3', 'Outlet 3', null);
insert into public.organization_members (organization_id, user_id, role) values
  ('90000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a9', 'owner');
insert into public.workshop_members (workshop_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'manager'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'advisor'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a5', 'accounts'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a6', 'viewer'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a7', 'advisor'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000a8', 'advisor');

insert into public.employees (id, workshop_id, name, role) values
  ('50000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 'Tech T', 'technician');

-- The technician joins through an invite matched on phone, linking their employee record.
insert into public.workshop_invites (workshop_id, phone, role, display_name, employee_id) values
  ('10000000-0000-0000-0000-000000000001', '9800000004', 'technician', 'Tech T', '50000000-0000-0000-0000-000000000004');

-- Same car (plate only, imported) at outlet 1 and outlet 2; another at outlet 3.
insert into public.customers (id, workshop_id, name, phone) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Cust 1', '9876500001'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'Cust 2', '9876500001'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003', 'Cust 3', '9876500001');
insert into public.vehicles (id, workshop_id, customer_id, registration_no, vin_status, source, legacy_ref) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'TN38AX0001', 'pending', 'okmechanic', 'v1');
insert into public.vehicles (id, workshop_id, customer_id, registration_no, vin) values
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'TN38AX0001', '1HGCM82633A004352'),
  ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000003', 'TN38AX0001', '1HGCM82633A004352');

-- Master record: VIN capture at outlet 2 gave the plate-only identity its VIN,
-- so all three rows point at one car.
do $$
declare n int;
begin
  select count(distinct identity_id) into n from public.vehicles;
  if n <> 1 then raise exception 'expected one master vehicle record, got %', n; end if;
  select count(*) into n from public.vehicle_identities;
  if n <> 1 then raise exception 'expected one identity row, got %', n; end if;
end;
$$;

-- Two plate-only identities merge when the VIN arrives on one that already exists.
insert into public.vehicles (id, workshop_id, registration_no, vin_status, source, legacy_ref) values
  ('30000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000001', 'KA01ZZ0009', 'pending', 'okmechanic', 'v9');
insert into public.vehicles (id, workshop_id, registration_no, vin) values
  ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000002', 'KA01ZZ0010', 'WVWZZZ1JZXW000009');
update public.vehicles set vin = 'WVWZZZ1JZXW000009' where id = '30000000-0000-0000-0000-000000000009';
do $$
declare a uuid; b uuid; n int;
begin
  select identity_id into a from public.vehicles where id = '30000000-0000-0000-0000-000000000009';
  select identity_id into b from public.vehicles where id = '30000000-0000-0000-0000-00000000000a';
  if a is distinct from b then raise exception 'VIN capture should merge into the existing identity'; end if;
  select count(*) into n from public.vehicle_identities where registration_no = 'KA01ZZ0009' and vin is null;
  if n <> 0 then raise exception 'orphan plate-only identity should be removed'; end if;
end;
$$;

insert into public.job_cards (id, workshop_id, customer_id, vehicle_id, source, legacy_ref, total_amount) values
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'okmechanic', 'j1', 1000),
  ('40000000-0000-0000-0000-000000000011', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'okmechanic', 'j11', 500);
insert into public.job_cards (id, workshop_id, customer_id, vehicle_id, total_amount) values
  ('40000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002', 2000),
  ('40000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000003', 3000);
insert into public.job_card_lines (workshop_id, job_card_id, line_type, description, rate, total) values
  ('10000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000002', 'labour', 'Periodic service', 2000, 2000);
insert into public.invoices (workshop_id, job_card_id, invoice_no, invoice_date, total_amount) values
  ('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'INV-1', current_date, 1000),
  ('10000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000002', 'INV-2', current_date, 2000);
insert into public.job_card_technicians (job_card_id, employee_id, workshop_id) values
  ('40000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001');

set local role authenticated;

-- Technician: accept invite, then see only the assigned job and no customers.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a4', true);
do $$
declare n int;
begin
  n := public.accept_workshop_invites();
  if n <> 1 then raise exception 'technician should accept 1 invite, got %', n; end if;
  if public.workshop_role('10000000-0000-0000-0000-000000000001') <> 'technician' then raise exception 'invite should grant technician'; end if;
  select count(*) into n from public.job_cards;
  if n <> 1 then raise exception 'technician should see only the assigned job card, saw %', n; end if;
  select count(*) into n from public.customers;
  if n <> 0 then raise exception 'technician must not see customers, saw %', n; end if;
  select count(*) into n from public.invoices;
  if n <> 0 then raise exception 'technician must not see invoices'; end if;
  select count(*) into n from public.vehicles;
  if n <> 1 then raise exception 'technician should see the vehicle on the assigned job, saw %', n; end if;

  update public.job_cards set status = 'in_progress', internal_notes = 'started' where id = '40000000-0000-0000-0000-000000000001';
  begin
    update public.job_cards set total_amount = 1 where id = '40000000-0000-0000-0000-000000000001';
    raise exception 'technician should not change amounts';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.job_cards set status = 'closed' where id = '40000000-0000-0000-0000-000000000001';
    raise exception 'technician should not close jobs';
  exception when insufficient_privilege then null;
  end;
  update public.job_cards set status = 'in_progress' where id = '40000000-0000-0000-0000-000000000011';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'technician must not update unassigned jobs'; end if;
end;
$$;

-- Accounts: reads customers, can't create them; can bill.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a5', true);
do $$
declare n int;
begin
  select count(*) into n from public.customers;
  if n <> 1 then raise exception 'accounts should read outlet customers, saw %', n; end if;
  begin
    insert into public.customers (workshop_id, name) values ('10000000-0000-0000-0000-000000000001', 'Nope');
    raise exception 'accounts should not create customers';
  exception when insufficient_privilege then null;
  end;
  -- Invoices are raised through issue_invoice() (see billing_test.sql), never inserted directly.
  begin
    insert into public.invoices (workshop_id, job_card_id, invoice_no, invoice_date, total_amount)
    values ('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'INV-1', current_date, 1000);
    raise exception 'invoices should only be raised through issue_invoice()';
  exception when insufficient_privilege then null;
  end;
end;
$$;

-- Viewer: reads, writes nothing.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a6', true);
do $$
declare n int;
begin
  select count(*) into n from public.invoices where workshop_id = '10000000-0000-0000-0000-000000000001';
  if n <> 1 then raise exception 'viewer should read invoices'; end if;
  begin
    insert into public.payments (workshop_id, job_card_id, amount, method) values ('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 10, 'cash');
    raise exception 'viewer should not record payments';
  exception when insufficient_privilege then null;
  end;
end;
$$;

-- Advisor at outlet 1: network history of the shared car, but not outlet 2's
-- bills or customer, and nothing from outlet 3 (outside the network).
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', true);
do $$
declare n int;
begin
  select count(*) into n from public.job_cards where workshop_id = '10000000-0000-0000-0000-000000000002';
  if n <> 1 then raise exception 'advisor should see the network job card from outlet 2, saw %', n; end if;
  select count(*) into n from public.job_card_lines where workshop_id = '10000000-0000-0000-0000-000000000002';
  if n <> 1 then raise exception 'advisor should see work done at outlet 2, saw %', n; end if;
  select count(*) into n from public.job_cards where workshop_id = '10000000-0000-0000-0000-000000000003';
  if n <> 0 then raise exception 'outlet 3 is outside the network'; end if;
  select count(*) into n from public.invoices where workshop_id = '10000000-0000-0000-0000-000000000002';
  if n <> 0 then raise exception 'outlet 2 invoices are private'; end if;
  select count(*) into n from public.customers where workshop_id = '10000000-0000-0000-0000-000000000002';
  if n <> 0 then raise exception 'outlet 2 customers are private'; end if;
  -- read-only: can't edit outlet 2's job card
  update public.job_cards set internal_notes = 'x' where id = '40000000-0000-0000-0000-000000000002';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'network history must be read-only'; end if;
  select count(*) into n from public.vehicle_identities;
  if n < 1 then raise exception 'advisor should read the master vehicle record'; end if;
end;
$$;

-- Advisor at outlet 3 (no network) sees only their own job.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', true);
do $$
declare n int;
begin
  select count(*) into n from public.job_cards;
  if n <> 1 then raise exception 'standalone outlet should see only its own job card, saw %', n; end if;
end;
$$;

-- Head office owner: owner role in both network outlets without direct membership.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', true);
do $$
declare n int;
begin
  select count(*) into n from public.workshops;
  if n <> 2 then raise exception 'head office should see 2 outlets, saw %', n; end if;
  select count(*) into n from public.invoices;
  if n <> 2 then raise exception 'head office should see both outlets'' invoices, saw %', n; end if;
  select count(*) into n from public.my_workshops() where role = 'owner';
  if n <> 2 then raise exception 'my_workshops should list 2 outlets as owner, got %', n; end if;
end;
$$;

-- Manager: can invite staff, not owners or managers; can't promote anyone to manager.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $$
declare n int;
begin
  insert into public.workshop_invites (workshop_id, email, role) values ('10000000-0000-0000-0000-000000000001', 'n@example.test', 'advisor');
  begin
    insert into public.workshop_invites (workshop_id, email, role) values ('10000000-0000-0000-0000-000000000001', 'n@example.test', 'owner');
    raise exception 'manager should not invite owners';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.workshop_members set role = 'manager' where user_id = '00000000-0000-0000-0000-0000000000a3';
    raise exception 'manager should not promote to manager';
  exception when insufficient_privilege then null;
  end;
  update public.workshop_members set role = 'owner' where user_id = '00000000-0000-0000-0000-0000000000a2';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'manager must not promote themselves'; end if;
  select count(*) into n from public.list_workshop_members('10000000-0000-0000-0000-000000000001');
  if n <> 6 then raise exception 'team list should have 6 members, got %', n; end if;
end;
$$;

-- Invite matched on email, case-insensitively.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000aa', true);
do $$
begin
  if public.accept_workshop_invites() <> 1 then raise exception 'email invite should be accepted'; end if;
  if public.workshop_role('10000000-0000-0000-0000-000000000001') <> 'advisor' then raise exception 'email invite should grant advisor'; end if;
end;
$$;

-- Owner can't remove the last owner.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $$
begin
  begin
    delete from public.workshop_members where user_id = '00000000-0000-0000-0000-0000000000a1' and workshop_id = '10000000-0000-0000-0000-000000000001';
    raise exception 'last owner should not be removable';
  exception when check_violation then null;
  end;
end;
$$;

reset role;
rollback;
\echo 'roles_test.sql: all checks passed'
