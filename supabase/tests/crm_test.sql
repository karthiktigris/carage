-- CRM: service-due status, the follow-up queue and the contact log.
-- Run after the migrations on a scratch database (see scripts/db/test.sh).
\set ON_ERROR_STOP on
begin;

-- a = advisor, v = viewer at outlet 1; x = advisor at outlet 2.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'crm-a@example.test'),
  ('00000000-0000-0000-0000-0000000000c2', 'crm-v@example.test'),
  ('00000000-0000-0000-0000-0000000000c3', 'crm-x@example.test');
insert into public.workshops (id, slug, name) values
  ('12000000-0000-0000-0000-000000000001', 'crm-outlet-1', 'Outlet 1'),
  ('12000000-0000-0000-0000-000000000002', 'crm-outlet-2', 'Outlet 2');
insert into public.workshop_members (workshop_id, user_id, role) values
  ('12000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'advisor'),
  ('12000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c2', 'viewer'),
  ('12000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c3', 'advisor');

-- c1 is a regular; c2 said no to reminders; c3 hasn't been in for two years.
insert into public.customers (id, workshop_id, name, phone) values
  ('22000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', 'Regular', '9876522221'),
  ('22000000-0000-0000-0000-000000000002', '12000000-0000-0000-0000-000000000001', 'No reminders', '9876522222'),
  ('22000000-0000-0000-0000-000000000003', '12000000-0000-0000-0000-000000000001', 'Lapsed', '9876522223');
insert into public.customer_consents (workshop_id, customer_id, purpose, granted, channel) values
  ('12000000-0000-0000-0000-000000000001', '22000000-0000-0000-0000-000000000002', 'reminders', false, 'counter');

insert into public.vehicles (id, workshop_id, customer_id, registration_no, vin, insurance_expiry_on) values
  ('32000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', '22000000-0000-0000-0000-000000000001', 'TN38CR0001', 'MA3EWDE1S00654321', current_date + 20);
insert into public.vehicles (id, workshop_id, customer_id, registration_no, vin_status, source, legacy_ref) values
  ('32000000-0000-0000-0000-000000000002', '12000000-0000-0000-0000-000000000001', '22000000-0000-0000-0000-000000000002', 'TN38CR0002', 'pending', 'okmechanic', 'crm-v2'),
  ('32000000-0000-0000-0000-000000000003', '12000000-0000-0000-0000-000000000001', '22000000-0000-0000-0000-000000000003', 'TN38CR0003', 'pending', 'okmechanic', 'crm-v3');

-- v1: a PMS 180 days ago and a later brake job; a Carage job delivered 3 days ago.
insert into public.job_cards (id, workshop_id, job_no, customer_id, vehicle_id, status, opened_at, odometer_km, total_amount, source, legacy_ref) values
  ('42000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', 'RO1', '22000000-0000-0000-0000-000000000001', '32000000-0000-0000-0000-000000000001', 'delivered', now() - interval '180 days', 20000, 4000, 'okmechanic', 'crm-j1'),
  ('42000000-0000-0000-0000-000000000002', '12000000-0000-0000-0000-000000000001', 'RO2', '22000000-0000-0000-0000-000000000001', '32000000-0000-0000-0000-000000000001', 'delivered', now() - interval '60 days', 23000, 1500, 'okmechanic', 'crm-j2'),
  ('42000000-0000-0000-0000-000000000003', '12000000-0000-0000-0000-000000000001', 'RO3', '22000000-0000-0000-0000-000000000002', '32000000-0000-0000-0000-000000000002', 'delivered', now() - interval '180 days', null, 3000, 'okmechanic', 'crm-j3'),
  ('42000000-0000-0000-0000-000000000004', '12000000-0000-0000-0000-000000000001', 'RO4', '22000000-0000-0000-0000-000000000003', '32000000-0000-0000-0000-000000000003', 'delivered', now() - interval '730 days', null, 2500, 'okmechanic', 'crm-j4');
insert into public.job_cards (id, workshop_id, job_no, customer_id, vehicle_id, status, opened_at, delivered_at, total_amount) values
  ('42000000-0000-0000-0000-000000000005', '12000000-0000-0000-0000-000000000001', 'RO5', '22000000-0000-0000-0000-000000000001', '32000000-0000-0000-0000-000000000001', 'delivered', now() - interval '4 days', now() - interval '3 days', 800);
insert into public.job_card_lines (workshop_id, job_card_id, line_type, description, source) values
  ('12000000-0000-0000-0000-000000000001', '42000000-0000-0000-0000-000000000001', 'labour', 'PMS - General chekup', 'okmechanic'),
  ('12000000-0000-0000-0000-000000000001', '42000000-0000-0000-0000-000000000002', 'labour', 'Brake pad r/r', 'okmechanic'),
  ('12000000-0000-0000-0000-000000000001', '42000000-0000-0000-0000-000000000003', 'labour', 'PMS', 'okmechanic'),
  ('12000000-0000-0000-0000-000000000001', '42000000-0000-0000-0000-000000000004', 'labour', 'General checkup', 'okmechanic'),
  ('12000000-0000-0000-0000-000000000001', '42000000-0000-0000-0000-000000000005', 'labour', 'Wheel alignment', 'carage');

set local role authenticated;

-- Advisor at outlet 1.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
do $$
declare
  s record;
  n int;
  t record;
begin
  select * into s from public.crm_vehicle_status where vehicle_id = '32000000-0000-0000-0000-000000000001';
  if s.visits <> 3 then raise exception 'expected 3 visits, got %', s.visits; end if;
  if s.total_spent <> 6300 then raise exception 'expected 6300 spent, got %', s.total_spent; end if;
  if s.last_service_job_id <> '42000000-0000-0000-0000-000000000001' then raise exception 'last service should be the PMS, not the brake job'; end if;
  if s.service_due_on is null or s.service_due_on not between current_date - 2 and current_date + 7 then
    raise exception 'service should be due about 6 months after the PMS, got %', s.service_due_on;
  end if;
  if s.km_per_day is null then raise exception 'km per day should come from the two readings'; end if;

  n := public.crm_refresh_queue('12000000-0000-0000-0000-000000000001');
  -- v1 service due, v1 post-service, v1 insurance. Not v2 (said no), not v3 (lapsed).
  if n <> 3 then raise exception 'expected 3 tasks, got %', n; end if;
  if exists (select 1 from public.crm_tasks where customer_id in ('22000000-0000-0000-0000-000000000002', '22000000-0000-0000-0000-000000000003')) then
    raise exception 'opted-out and lapsed customers should not be queued';
  end if;
  n := public.crm_refresh_queue('12000000-0000-0000-0000-000000000001');
  if n <> 0 then raise exception 'refresh should be idempotent, added %', n; end if;

  -- No answer: stays open, due tomorrow, one attempt.
  select * into t from public.crm_tasks where kind = 'post_service';
  perform public.crm_log_contact(t.id, 'call', 'no_answer', null, null, null);
  select * into t from public.crm_tasks where id = t.id;
  if t.status <> 'open' or t.attempts <> 1 or t.due_on <> (now() at time zone 'Asia/Kolkata')::date + 1 then
    raise exception 'no answer should keep the task open for tomorrow: % % %', t.status, t.attempts, t.due_on;
  end if;
  -- Reached with a rating: done.
  perform public.crm_log_contact(t.id, 'whatsapp', 'reached', 'All good', 5::smallint, null);
  select * into t from public.crm_tasks where id = t.id;
  if t.status <> 'done' or t.rating <> 5 or t.completed_at is null then raise exception 'reached should close the task'; end if;
  begin
    perform public.crm_log_contact(t.id, 'call', 'reached', null, null, null);
    raise exception 'closed task accepted another contact';
  exception when check_violation then null;
  end;
  select count(*) into n from public.customer_interactions where task_id = t.id;
  if n <> 2 then raise exception 'expected 2 logged contacts, got %', n; end if;

  -- Opting out logs the refusal and cancels the other reminders.
  select * into t from public.crm_tasks where kind = 'service_due';
  perform public.crm_log_contact(t.id, 'call', 'opted_out', 'Does own servicing', null, null);
  if (select status from public.crm_tasks where kind = 'insurance_renewal') <> 'cancelled' then
    raise exception 'opting out should cancel the open insurance reminder';
  end if;
  if (select reminders_consent from public.crm_vehicle_status where vehicle_id = '32000000-0000-0000-0000-000000000001') is distinct from false then
    raise exception 'opting out should record reminders consent as refused';
  end if;
end;
$$;

-- Viewer reads but can't refresh the queue.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', true);
do $$
begin
  if (select count(*) from public.crm_tasks) <> 3 then raise exception 'viewer should read the outlet''s tasks'; end if;
  begin
    perform public.crm_refresh_queue('12000000-0000-0000-0000-000000000001');
    raise exception 'viewer refreshed the queue';
  exception when insufficient_privilege then null;
  end;
end;
$$;

-- Another outlet sees nothing of outlet 1.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c3', true);
do $$
begin
  if exists (select 1 from public.crm_tasks) then raise exception 'outlet 2 sees outlet 1 tasks'; end if;
  if exists (select 1 from public.customer_interactions) then raise exception 'outlet 2 sees outlet 1 contacts'; end if;
  if exists (select 1 from public.crm_vehicle_status) then raise exception 'outlet 2 sees outlet 1 vehicles'; end if;
  begin
    perform public.crm_refresh_queue('12000000-0000-0000-0000-000000000001');
    raise exception 'outlet 2 refreshed outlet 1 queue';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
\echo 'crm_test.sql: all checks passed'
rollback;
