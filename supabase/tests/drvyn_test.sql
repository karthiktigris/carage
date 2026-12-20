-- DRVYN owner app: linking, garage and history access.
-- Run after the migrations on a scratch database (see scripts/db/test.sh).
\set ON_ERROR_STOP on
begin;

-- o = owner who signs in with the workshop's number; p = someone else;
-- s = advisor at outlet 1; n = the next owner of the car, later.
insert into auth.users (id, email, phone, phone_confirmed_at, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000d1', null, '919876522222', now(), null),
  ('00000000-0000-0000-0000-0000000000d2', 'p@example.test', null, null, now()),
  ('00000000-0000-0000-0000-0000000000d3', 's@example.test', null, null, now()),
  ('00000000-0000-0000-0000-0000000000d4', 'n@example.test', null, null, now());
insert into public.workshops (id, slug, name) values
  ('12000000-0000-0000-0000-000000000001', 'dv-outlet-1', 'Outlet 1');
insert into public.workshop_members (workshop_id, user_id, role) values
  ('12000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000d3', 'advisor');
insert into public.customers (id, workshop_id, name, phone) values
  ('22000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', 'Earlier Owner', '9876500000'),
  ('22000000-0000-0000-0000-000000000002', '12000000-0000-0000-0000-000000000001', 'Priya Raman', '9876522222'),
  ('22000000-0000-0000-0000-000000000003', '12000000-0000-0000-0000-000000000001', 'Next Owner', '9876533333');
insert into public.vehicles (id, workshop_id, customer_id, registration_no, vin_status, source, legacy_ref, odometer_km, odometer_recorded_on, model_text) values
  ('32000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', '22000000-0000-0000-0000-000000000002', 'TN37BC9453', 'pending', 'okmechanic', 'dv1', 41020, '2026-10-12', 'Swift');
-- Five other Swifts that had spark plugs changed (at 30k..70k km), and four that had a clutch (too few to show).
insert into public.vehicles (workshop_id, customer_id, registration_no, vin_status, source, legacy_ref, model_text)
select '12000000-0000-0000-0000-000000000001', '22000000-0000-0000-0000-000000000001', 'TN01ZZ000' || g, 'pending', 'okmechanic', 'peer' || g, 'SWIFT'
from generate_series(1, 5) g;
insert into public.job_cards (id, workshop_id, job_no, customer_id, vehicle_id, source, legacy_ref, odometer_km)
select ('43000000-0000-0000-0000-00000000000' || g)::uuid, '12000000-0000-0000-0000-000000000001', 'RP' || g, '22000000-0000-0000-0000-000000000001',
       (select id from public.vehicles where legacy_ref = 'peer' || g), 'okmechanic', 'pj' || g, 20000 + g * 10000
from generate_series(1, 5) g;
insert into public.job_card_lines (workshop_id, job_card_id, line_type, description)
select '12000000-0000-0000-0000-000000000001', ('43000000-0000-0000-0000-00000000000' || g)::uuid, 'part', 'SPARK PLUG IRIDIUM'
from generate_series(1, 5) g;
insert into public.job_card_lines (workshop_id, job_card_id, line_type, description)
select '12000000-0000-0000-0000-000000000001', ('43000000-0000-0000-0000-00000000000' || g)::uuid, 'labour', 'Clutch overhaul'
from generate_series(1, 4) g;
insert into public.job_cards (id, workshop_id, job_no, customer_id, vehicle_id, source, legacy_ref, opened_at, total_amount, status) values
  ('42000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', 'RO1', '22000000-0000-0000-0000-000000000001', '32000000-0000-0000-0000-000000000001', 'okmechanic', 'dj1', '2024-01-10', 4000, 'invoiced'),
  ('42000000-0000-0000-0000-000000000002', '12000000-0000-0000-0000-000000000001', 'RO2', '22000000-0000-0000-0000-000000000002', '32000000-0000-0000-0000-000000000001', 'okmechanic', 'dj2', '2025-01-10', 5640, 'invoiced'),
  ('42000000-0000-0000-0000-000000000003', '12000000-0000-0000-0000-000000000001', 'RO3', '22000000-0000-0000-0000-000000000003', '32000000-0000-0000-0000-000000000001', 'okmechanic', 'dj3', '2026-11-10', 999, 'invoiced');
insert into public.job_card_lines (workshop_id, job_card_id, line_type, description, total) values
  ('12000000-0000-0000-0000-000000000001', '42000000-0000-0000-0000-000000000002', 'labour', 'PMS', 1000),
  ('12000000-0000-0000-0000-000000000001', '42000000-0000-0000-0000-000000000002', 'part', 'Engine oil 3.5L', 2000);

set local role authenticated;

-- The owner signs in with the number on file: the car appears in the garage.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
do $$
declare
  n int;
  r record;
begin
  n := public.link_owner_accounts();
  assert n = 1, format('expected 1 car added, got %s', n);
  assert public.link_owner_accounts() = 0, 'a second sign-in adds nothing';
  select count(*) into n from public.owner_cars;
  assert n = 1, 'owner sees their one car';
  select * into r from public.owner_garage();
  assert r.workshop_odometer_km = 41020, 'garage shows the workshop odometer';
  assert r.visits = 1, format('only the owner''s own visits count, got %s', r.visits);

  -- History: own visit with amount, the earlier owner's visit without, the later owner's not at all.
  select count(*) into n from public.owner_car_history((select id from public.owner_cars));
  assert n = 2, format('expected 2 visits in history, got %s', n);
  select * into r from public.owner_car_history((select id from public.owner_cars)) where job_no = 'RO1';
  assert r.total_amount is null and not r.own_visit, 'earlier owner''s amount is hidden';
  select * into r from public.owner_car_history((select id from public.owner_cars)) where job_no = 'RO2';
  assert r.total_amount = 5640 and r.labour = array['PMS'] and r.parts = array['Engine oil 3.5L'], 'own visit has amount and lines';

  -- Owners can't read workshop tables directly.
  select count(*) into n from public.customers;
  assert n = 0, 'owner reads no customer rows';
  select count(*) into n from public.job_cards;
  assert n = 0, 'owner reads no job cards';

  -- The workshop link of a car can't be moved by the owner.
  begin
    update public.owner_cars set identity_id = null;
    assert false, 'identity change should fail';
  exception when insufficient_privilege then null;
  end;
  -- A hand-added car never gets a workshop link.
  begin
    insert into public.owner_cars (user_id, identity_id, registration_no)
    values ('00000000-0000-0000-0000-0000000000d1', (select identity_id from public.owner_cars limit 1), 'TN01AA0001');
    assert false, 'linking a car by hand should fail';
  exception when insufficient_privilege then null;
  end;
  insert into public.owner_cars (user_id, registration_no) values ('00000000-0000-0000-0000-0000000000d1', 'KA01AB1234');

  -- Cars like yours: spark plugs from 5 Swifts (median 50,000 km), clutch hidden with only 4.
  select * into r from public.owner_car_insights((select id from public.owner_cars where identity_id is not null)) where item_key = 'spark_plugs';
  assert r.cars = 5 and r.median_first_km = 50000, format('spark plug insight wrong: %s', r);
  select count(*) into n from public.owner_car_insights((select id from public.owner_cars where identity_id is not null)) where item_key = 'clutch';
  assert n = 0, 'figures backed by fewer than 5 cars stay hidden';

  -- Reminder consent goes to the linked customer record.
  perform public.owner_set_consent('reminders', false);
end;
$$;
reset role;
do $$
begin
  assert (select granted from public.customer_consents
          where customer_id = '22000000-0000-0000-0000-000000000002' and purpose = 'reminders' and channel = 'drvyn_app') = false,
         'consent recorded on the linked customer';
end;
$$;

set local role authenticated;
-- Someone else sees nothing, and typing the plate gives them nothing either.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
do $$
declare
  n int;
begin
  assert public.link_owner_accounts() = 0, 'no match by email';
  select count(*) into n from public.owner_cars;
  assert n = 0, 'stranger sees no cars';
  select count(*) into n from public.owner_garage();
  assert n = 0, 'stranger gets no garage facts';
  insert into public.owner_cars (user_id, registration_no) values ('00000000-0000-0000-0000-0000000000d2', 'TN37BC9453');
  select count(*) into n from public.owner_car_history((select id from public.owner_cars));
  assert n = 0, 'a hand-added plate shows no workshop history';

  -- Costs: own car fine, twice-sent offline entry stored once, someone else's car refused.
  insert into public.owner_fuel_logs (client_id, car_id, filled_on, odometer_km, quantity, unit, amount)
  values ('51000000-0000-0000-0000-000000000001', (select id from public.owner_cars), '2026-12-18', 42180, 25.4, 'l', 2640)
  on conflict (user_id, client_id) do nothing;
  insert into public.owner_fuel_logs (client_id, car_id, filled_on, odometer_km, quantity, unit, amount)
  values ('51000000-0000-0000-0000-000000000001', (select id from public.owner_cars), '2026-12-18', 42180, 25.4, 'l', 2640)
  on conflict (user_id, client_id) do nothing;
  select count(*) into n from public.owner_fuel_logs;
  assert n = 1, 'duplicate offline entry stored once';
  begin
    insert into public.owner_expenses (client_id, car_id, spent_on, category, amount)
    values (gen_random_uuid(), (select id from public.owner_cars where user_id <> '00000000-0000-0000-0000-0000000000d2' limit 1), '2026-12-18', 'tolls', 100);
    assert false, 'expense on a car you cannot see should fail';
  exception when not_null_violation or check_violation or insufficient_privilege then null;
  end;
end;
$$;

-- Invites: the advisor invites the next owner; they accept with an email login.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d3', true);
create temp table t_invite as select public.create_owner_invite('22000000-0000-0000-0000-000000000003') as token;
grant select on t_invite to authenticated;
do $$
declare
  n int;
begin
  select count(*) into n from public.owner_invites;
  assert n = 1, 'advisor sees the invite';
end;
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d4', true);
do $$
declare
  r record;
  n int;
begin
  select * into r from public.owner_invite_preview((select token from t_invite));
  assert r.workshop_name = 'Outlet 1' and r.customer_first_name = 'Next' and r.valid, 'preview shows the invite';
  begin
    perform public.create_owner_invite('22000000-0000-0000-0000-000000000002');
    assert false, 'non-staff cannot create invites';
  exception when insufficient_privilege then null;
  end;
  -- Next Owner has no vehicle record yet, so nothing is added, but the link is made.
  perform public.accept_owner_invite((select token from t_invite));
  select count(*) into n from public.owner_links;
  assert n = 1, 'invite links the customer';
  begin
    perform public.accept_owner_invite('not-a-token');
    assert false, 'bad token should fail';
  exception when invalid_parameter_value then null;
  end;
end;
$$;

-- The same invite can't be used by anyone else.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
do $$
begin
  perform public.accept_owner_invite((select token from t_invite));
  assert false, 'used invite should fail for another user';
exception when invalid_parameter_value then null;
end;
$$;

-- Bookings: the owner asks outlet 1; a stranger can't; the advisor confirms and checks in.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
create temp table t_booking as
select public.owner_request_booking(
  (select id from public.owner_cars where identity_id is not null),
  '12000000-0000-0000-0000-000000000001', array['40,000 km service', 'PUC test'],
  (now() at time zone 'Asia/Kolkata')::date + 2, 'Noise when braking') as id;
grant select on t_booking to authenticated;
do $$
declare
  n int;
begin
  select count(*) into n from public.service_bookings;
  assert n = 1, 'owner sees their booking';
  begin
    perform public.owner_request_booking((select id from public.owner_cars where identity_id is not null),
      '12000000-0000-0000-0000-000000000001', array['Wash'], (now() at time zone 'Asia/Kolkata')::date + 3, null);
    assert false, 'second open booking for the same car should fail';
  exception when unique_violation then null;
  end;
  begin
    perform public.staff_decide_booking((select id from t_booking), 'confirmed', null);
    assert false, 'owner cannot confirm their own booking';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
do $$
begin
  perform public.owner_request_booking((select id from public.owner_cars limit 1),
    '12000000-0000-0000-0000-000000000001', array['Wash'], (now() at time zone 'Asia/Kolkata')::date + 1, null);
  assert false, 'a hand-added car cannot be booked at a workshop';
exception when insufficient_privilege then null;
end;
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d3', true);
do $$
declare
  b record;
begin
  select * into b from public.service_bookings;
  assert b.jobs = array['40,000 km service', 'PUC test'] and b.status = 'requested', 'advisor sees the request';
  perform public.staff_decide_booking(b.id, 'confirmed', 'See you at 9');
  perform public.staff_booking_checked_in(b.id, '42000000-0000-0000-0000-000000000002');
  select * into b from public.service_bookings;
  assert b.status = 'checked_in' and b.job_card_id = '42000000-0000-0000-0000-000000000002', 'booking checked in';
end;
$$;

-- The first owner's car, as seen by the superuser, can't take the stranger's expense.
reset role;
do $$
declare
  other uuid := (select id from public.owner_cars where user_id = '00000000-0000-0000-0000-0000000000d1' and identity_id is not null);
begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
  begin
    insert into public.owner_expenses (client_id, car_id, spent_on, category, amount) values (gen_random_uuid(), other, '2026-12-18', 'tolls', 100);
    assert false, 'expense on another owner''s car should fail';
  exception when insufficient_privilege then null;
  end;
  reset role;
end;
$$;
select 'drvyn_test.sql: all checks passed';
rollback;
