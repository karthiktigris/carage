-- Check-in: job numbers, open_job_card(), photos and the job-media bucket.
-- Run after the migrations on a scratch database (see scripts/db/test.sh).
\set ON_ERROR_STOP on
begin;

-- a = advisor, t = technician, v = viewer at outlet 1; x = advisor at outlet 2.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000b1', 'a@example.test'),
  ('00000000-0000-0000-0000-0000000000b2', 't@example.test'),
  ('00000000-0000-0000-0000-0000000000b3', 'v@example.test'),
  ('00000000-0000-0000-0000-0000000000b4', 'x@example.test');
insert into public.workshops (id, slug, name) values
  ('11000000-0000-0000-0000-000000000001', 'ci-outlet-1', 'Outlet 1'),
  ('11000000-0000-0000-0000-000000000002', 'ci-outlet-2', 'Outlet 2');
insert into public.workshop_members (workshop_id, user_id, role) values
  ('11000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'advisor'),
  ('11000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b2', 'technician'),
  ('11000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b3', 'viewer'),
  ('11000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b4', 'advisor');
insert into public.customers (id, workshop_id, name, phone) values
  ('21000000-0000-0000-0000-000000000001', '11000000-0000-0000-0000-000000000001', 'Owner', '9876511111');
-- One imported car with history up to RO3893 and no VIN yet; one with a VIN.
insert into public.vehicles (id, workshop_id, customer_id, registration_no, vin_status, source, legacy_ref, odometer_km) values
  ('31000000-0000-0000-0000-000000000001', '11000000-0000-0000-0000-000000000001', '21000000-0000-0000-0000-000000000001', 'TN38AX0174', 'pending', 'okmechanic', 'cv1', 50000);
insert into public.vehicles (id, workshop_id, customer_id, registration_no, vin) values
  ('31000000-0000-0000-0000-000000000002', '11000000-0000-0000-0000-000000000001', '21000000-0000-0000-0000-000000000001', 'TN38BB0001', 'MA3EWDE1S00123456');
insert into public.job_cards (workshop_id, job_no, customer_id, vehicle_id, source, legacy_ref) values
  ('11000000-0000-0000-0000-000000000001', 'RO3893', '21000000-0000-0000-0000-000000000001', '31000000-0000-0000-0000-000000000001', 'okmechanic', 'cj1'),
  ('11000000-0000-0000-0000-000000000001', 'RO120', '21000000-0000-0000-0000-000000000001', '31000000-0000-0000-0000-000000000001', 'okmechanic', 'cj2');

set local role authenticated;

-- Advisor checks in the car with a VIN; numbers carry on from RO3893.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
do $$
declare
  r record;
  n int;
begin
  select * into r from public.open_job_card(
    '41000000-0000-0000-0000-000000000001', '31000000-0000-0000-0000-000000000002', 61000, 50::smallint,
    'Brake noise', 'Spare wheel, Jack', now() + interval '1 day',
    '[{"kind": "front", "path": "11000000-0000-0000-0000-000000000001/41000000-0000-0000-0000-000000000001/front.jpg"}]'::jsonb,
    '11000000-0000-0000-0000-000000000001/41000000-0000-0000-0000-000000000001/signature.png', 'Ravi');
  if r.job_no <> 'RO3894' then raise exception 'expected RO3894, got %', r.job_no; end if;

  select * into r from public.open_job_card(
    '41000000-0000-0000-0000-000000000002', '31000000-0000-0000-0000-000000000002', 61010, 50::smallint,
    null, null, null, '[]'::jsonb, null, null);
  if r.job_no <> 'RO3895' then raise exception 'expected RO3895, got %', r.job_no; end if;

  select count(*) into n from public.job_card_photos where job_card_id = '41000000-0000-0000-0000-000000000001';
  if n <> 1 then raise exception 'expected 1 photo, got %', n; end if;
  select count(*) into n from public.job_card_status_events where job_card_id = '41000000-0000-0000-0000-000000000001' and to_status = 'draft';
  if n <> 1 then raise exception 'check-in should log the opening status'; end if;
  select odometer_km into n from public.vehicles where id = '31000000-0000-0000-0000-000000000002';
  if n <> 61010 then raise exception 'vehicle odometer should be updated, got %', n; end if;

  -- A lower reading is kept on the job card but doesn't wind back the vehicle.
  perform public.open_job_card(
    '41000000-0000-0000-0000-000000000003', '31000000-0000-0000-0000-000000000002', 100, 0::smallint,
    null, null, null, null, null, null);
  select odometer_km into n from public.vehicles where id = '31000000-0000-0000-0000-000000000002';
  if n <> 61010 then raise exception 'odometer must not go backwards, got %', n; end if;

  -- No VIN, no job card.
  begin
    perform public.open_job_card(
      '41000000-0000-0000-0000-000000000004', '31000000-0000-0000-0000-000000000001', 51000, 25::smallint,
      null, null, null, null, null, null);
    raise exception 'job card without VIN should fail';
  exception when check_violation then null;
  end;

  -- Photos must sit in their own job card's folder.
  begin
    perform public.open_job_card(
      '41000000-0000-0000-0000-000000000005', '31000000-0000-0000-0000-000000000002', 61100, 25::smallint, null, null, null,
      '[{"kind": "front", "path": "11000000-0000-0000-0000-000000000002/41000000-0000-0000-0000-000000000005/x.jpg"}]'::jsonb,
      null, null);
    raise exception 'photo outside the job folder should fail';
  exception when check_violation then null;
  end;

  -- Capturing the VIN on the imported car lets it check in.
  update public.vehicles set vin = 'MA3EWDE1S00654321' where id = '31000000-0000-0000-0000-000000000001';
  perform public.open_job_card(
    '41000000-0000-0000-0000-000000000006', '31000000-0000-0000-0000-000000000001', 51000, 25::smallint,
    null, null, null, null, null, null);

  -- Storage: may upload into own outlet's folder only.
  insert into storage.objects (bucket_id, name) values
    ('job-media', '11000000-0000-0000-0000-000000000001/41000000-0000-0000-0000-000000000001/front.jpg');
  begin
    insert into storage.objects (bucket_id, name) values
      ('job-media', '11000000-0000-0000-0000-000000000002/41000000-0000-0000-0000-000000000009/front.jpg');
    raise exception 'advisor should not upload to another outlet';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name) values ('job-media', 'not-a-uuid/x/front.jpg');
    raise exception 'upload outside an outlet folder should fail';
  exception when insufficient_privilege then null;
  end;
end;
$$;

-- Viewer reads photos and files but can't check in.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b3', true);
do $$
declare n int;
begin
  select count(*) into n from public.job_card_photos;
  if n <> 1 then raise exception 'viewer should read photos, saw %', n; end if;
  select count(*) into n from storage.objects where bucket_id = 'job-media';
  if n <> 1 then raise exception 'viewer should read job media, saw %', n; end if;
  begin
    perform public.next_job_no('11000000-0000-0000-0000-000000000001');
    raise exception 'viewer should not take job numbers';
  exception when insufficient_privilege then null;
  end;
end;
$$;

-- Technician: no photos until assigned.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', true);
do $$
declare n int;
begin
  select count(*) into n from public.job_card_photos;
  if n <> 0 then raise exception 'unassigned technician should see no photos, saw %', n; end if;
  select count(*) into n from storage.objects;
  if n <> 0 then raise exception 'unassigned technician should see no files, saw %', n; end if;
end;
$$;

-- Another outlet sees nothing and its counter is its own.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b4', true);
do $$
declare n int;
begin
  select count(*) into n from public.job_card_photos;
  if n <> 0 then raise exception 'other outlet must not see photos'; end if;
  select count(*) into n from storage.objects;
  if n <> 0 then raise exception 'other outlet must not see files'; end if;
  if public.next_job_no('11000000-0000-0000-0000-000000000002') <> 'RO1' then raise exception 'new outlet should start at RO1'; end if;
end;
$$;

reset role;
rollback;
\echo 'check_in_test.sql: all checks passed'
