-- Tenant isolation and mandatory-VIN tests. Run after the migrations on a
-- scratch database (see scripts/db/test.sh). Any failure raises an exception.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

insert into public.workshops (id, slug, name) values
  ('10000000-0000-0000-0000-00000000000a', 'ws-a', 'Workshop A'),
  ('10000000-0000-0000-0000-00000000000b', 'ws-b', 'Workshop B');

insert into public.workshop_members (workshop_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'advisor'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'owner');

insert into public.customers (id, workshop_id, name, phone) values
  ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'Owner A', '9876543210'),
  ('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', 'Owner B', '9876543210');

-- Imported vehicle without VIN is allowed while pending.
insert into public.vehicles (id, workshop_id, customer_id, registration_no, vin_status, source, legacy_ref)
values ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a',
        '20000000-0000-0000-0000-00000000000a', 'TN38AX0174', 'pending', 'okmechanic', 'TN38AX0174');

-- A new (non-imported) vehicle without VIN is rejected.
do $$
begin
  begin
    insert into public.vehicles (workshop_id, registration_no) values ('10000000-0000-0000-0000-00000000000a', 'TN38AX9999');
    raise exception 'expected VIN check to fail';
  exception when check_violation then null;
  end;
  begin
    insert into public.vehicles (workshop_id, registration_no, vin_status) values ('10000000-0000-0000-0000-00000000000a', 'TN38AX9998', 'pending');
    raise exception 'expected pending-only-for-imports check to fail';
  exception when check_violation then null;
  end;
  begin
    insert into public.vehicles (workshop_id, registration_no, vin) values ('10000000-0000-0000-0000-00000000000a', 'TN38AX9997', 'MA3EWDE1S00I12345');
    raise exception 'expected malformed VIN (contains I) to fail';
  exception when check_violation then null;
  end;
end;
$$;

-- Opening a Carage job card on a VIN-pending vehicle is blocked...
do $$
begin
  begin
    insert into public.job_cards (workshop_id, customer_id, vehicle_id)
    values ('10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a');
    raise exception 'expected VIN-required trigger to fail';
  exception when check_violation then null;
  end;
end;
$$;

-- ...until the VIN is captured, which flips the status and snapshots the VIN.
update public.vehicles set vin = '1HGCM82633A004352' where id = '30000000-0000-0000-0000-00000000000a';
do $$
declare s public.vin_status;
begin
  select vin_status into s from public.vehicles where id = '30000000-0000-0000-0000-00000000000a';
  if s <> 'captured' then raise exception 'expected vin_status captured, got %', s; end if;
  if not public.vin_check_digit_valid('1HGCM82633A004352') then raise exception 'check digit should be valid'; end if;
  if public.vin_check_digit_valid('1HGCM82623A004352') then raise exception 'check digit should be invalid'; end if;
end;
$$;

insert into public.job_cards (id, workshop_id, customer_id, vehicle_id, total_amount, received_amount)
values ('40000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a',
        '20000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', 1000, 400);

do $$
declare v text; d numeric; n int;
begin
  select vin_at_open, due_amount into v, d from public.job_cards where id = '40000000-0000-0000-0000-00000000000a';
  if v is distinct from '1HGCM82633A004352' then raise exception 'vin_at_open not snapshotted'; end if;
  if d <> 600 then raise exception 'due_amount wrong: %', d; end if;
  select count(*) into n from public.job_card_status_events where job_card_id = '40000000-0000-0000-0000-00000000000a';
  if n <> 1 then raise exception 'expected 1 status event, got %', n; end if;
end;
$$;

-- Cross-tenant references are rejected by composite foreign keys.
do $$
begin
  begin
    insert into public.vehicles (workshop_id, customer_id, registration_no, vin)
    values ('10000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-00000000000a', 'KA01AB1234', 'WVWZZZ1JZXW000001');
    raise exception 'expected cross-tenant customer reference to fail';
  exception when foreign_key_violation then null;
  end;
end;
$$;

-- RLS: user A sees only workshop A.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
do $$
declare n int;
begin
  select count(*) into n from public.customers;
  if n <> 1 then raise exception 'user A should see 1 customer, saw %', n; end if;
  select count(*) into n from public.workshops;
  if n <> 1 then raise exception 'user A should see 1 workshop, saw %', n; end if;
  select count(*) into n from public.vehicle_makes;
  if n < 20 then raise exception 'makes should be readable, saw %', n; end if;
  select count(*) into n from public.insurers;
  if n < 20 then raise exception 'insurers should be readable, saw %', n; end if;

  -- cannot write into workshop B
  begin
    insert into public.customers (workshop_id, name) values ('10000000-0000-0000-0000-00000000000b', 'Sneaky');
    raise exception 'expected RLS to block insert into another workshop';
  exception when insufficient_privilege then null;
  end;

  -- advisors can't delete
  delete from public.customers where id = '20000000-0000-0000-0000-00000000000a';
  select count(*) into n from public.customers;
  if n <> 1 then raise exception 'advisor delete should be a no-op'; end if;

  -- import issues hidden from advisors
  select count(*) into n from public.import_issues;
  if n <> 0 then raise exception 'advisor should not see import issues'; end if;
end;
$$;

-- User B sees only workshop B.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', true);
do $$
declare n int;
begin
  select count(*) into n from public.customers where name = 'Owner A';
  if n <> 0 then raise exception 'user B must not see workshop A customers'; end if;
  select count(*) into n from public.job_cards;
  if n <> 0 then raise exception 'user B must not see workshop A job cards'; end if;
end;
$$;

-- Anonymous sees nothing.
reset role;
set local role anon;
do $$
declare n int;
begin
  select count(*) into n from public.customers;
  if n <> 0 then raise exception 'anon must see no customers'; end if;
end;
$$;

reset role;
rollback;
\echo 'rls_test.sql: all checks passed'
