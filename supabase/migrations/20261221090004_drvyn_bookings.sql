-- DRVYN step 4: owners request a service from the app; the workshop
-- confirms or declines it in Carage and checks the car in from it.

create type public.booking_status as enum ('requested', 'confirmed', 'declined', 'cancelled', 'checked_in');

create table public.service_bookings (
  id            uuid primary key default gen_random_uuid(),
  workshop_id   uuid not null references public.workshops (id) on delete cascade,
  vehicle_id    uuid not null,
  customer_id   uuid not null,
  owner_car_id  uuid references public.owner_cars (id) on delete set null,
  user_id       uuid references auth.users (id) on delete set null,
  jobs          text[] not null default '{}',
  drop_off_on   date not null,
  notes         text check (char_length(notes) <= 1000),
  status        public.booking_status not null default 'requested',
  staff_note    text check (char_length(staff_note) <= 500),
  decided_by    uuid references auth.users (id) on delete set null,
  decided_at    timestamptz,
  job_card_id   uuid,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  foreign key (vehicle_id, workshop_id) references public.vehicles (id, workshop_id) on delete cascade,
  foreign key (customer_id, workshop_id) references public.customers (id, workshop_id) on delete cascade,
  foreign key (job_card_id, workshop_id) references public.job_cards (id, workshop_id) on delete set null (job_card_id)
);
create index service_bookings_workshop_idx on public.service_bookings (workshop_id, status, drop_off_on);
create index service_bookings_user_idx on public.service_bookings (user_id, created_at desc);
create trigger service_bookings_updated_at before update on public.service_bookings
  for each row execute function public.set_updated_at();

alter table public.service_bookings enable row level security;
-- Owners read their own requests; every change goes through the functions below.
create policy "owners read their bookings" on public.service_bookings for select to authenticated
  using (user_id = (select auth.uid()));
create policy "staff read bookings" on public.service_bookings for select to authenticated
  using (public.has_workshop_role(workshop_id, array['owner','manager','advisor','viewer']::public.member_role[]));

-- The owner asks a workshop that has the car on its books (through their
-- linked customer record) to take it on a day.
create or replace function public.owner_request_booking(p_car uuid, p_workshop uuid, p_jobs text[], p_drop_off date, p_notes text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  v record;
  booking uuid;
begin
  select ve.id, ve.customer_id into v
  from public.owner_cars c
  join public.vehicles ve on ve.identity_id = c.identity_id and ve.workshop_id = p_workshop
  where c.id = p_car and c.user_id = uid
    and ve.customer_id in (select public.my_owner_customer_ids())
  limit 1;
  if v.id is null then
    raise exception 'This workshop doesn''t have your car on its books' using errcode = 'insufficient_privilege';
  end if;
  if p_drop_off < (now() at time zone 'Asia/Kolkata')::date or p_drop_off > (now() at time zone 'Asia/Kolkata')::date + 60 then
    raise exception 'Choose a day in the next two months' using errcode = 'invalid_parameter_value';
  end if;
  if coalesce(array_length(p_jobs, 1), 0) = 0 and coalesce(trim(p_notes), '') = '' then
    raise exception 'Say what the car needs' using errcode = 'invalid_parameter_value';
  end if;
  if exists (select 1 from public.service_bookings b where b.vehicle_id = v.id and b.status in ('requested', 'confirmed')) then
    raise exception 'This car already has a booking waiting. Cancel it first to make a new one' using errcode = 'unique_violation';
  end if;
  insert into public.service_bookings (workshop_id, vehicle_id, customer_id, owner_car_id, user_id, jobs, drop_off_on, notes)
  values (p_workshop, v.id, v.customer_id, p_car, uid, coalesce(p_jobs[1:20], '{}'), p_drop_off, nullif(trim(p_notes), ''))
  returning id into booking;
  return booking;
end;
$$;
grant execute on function public.owner_request_booking(uuid, uuid, text[], date, text) to authenticated;

create or replace function public.owner_cancel_booking(p_booking uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.service_bookings set status = 'cancelled'
  where id = p_booking and user_id = (select auth.uid()) and status in ('requested', 'confirmed');
  if not found then
    raise exception 'This booking can no longer be cancelled' using errcode = 'invalid_parameter_value';
  end if;
end;
$$;
grant execute on function public.owner_cancel_booking(uuid) to authenticated;

-- Advisors confirm or decline a request, optionally with a note for the owner.
create or replace function public.staff_decide_booking(p_booking uuid, p_status public.booking_status, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws uuid;
begin
  select workshop_id into ws from public.service_bookings where id = p_booking;
  if ws is null or not public.has_workshop_role(ws, array['owner','manager','advisor']::public.member_role[]) then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_status not in ('confirmed', 'declined') then
    raise exception 'Confirm or decline only' using errcode = 'invalid_parameter_value';
  end if;
  update public.service_bookings
  set status = p_status, staff_note = nullif(trim(p_note), ''), decided_by = (select auth.uid()), decided_at = now()
  where id = p_booking and status in ('requested', 'confirmed');
  if not found then
    raise exception 'This booking has already been dealt with' using errcode = 'invalid_parameter_value';
  end if;
end;
$$;
grant execute on function public.staff_decide_booking(uuid, public.booking_status, text) to authenticated;

-- Called after check-in opens the job card for a booked car.
create or replace function public.staff_booking_checked_in(p_booking uuid, p_job uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b record;
begin
  select * into b from public.service_bookings where id = p_booking;
  if b.id is null or not public.has_workshop_role(b.workshop_id, array['owner','manager','advisor']::public.member_role[]) then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.job_cards j where j.id = p_job and j.workshop_id = b.workshop_id and j.vehicle_id = b.vehicle_id) then
    raise exception 'That job card is not for this booking''s car' using errcode = 'invalid_parameter_value';
  end if;
  update public.service_bookings set status = 'checked_in', job_card_id = p_job
  where id = p_booking and status in ('requested', 'confirmed');
end;
$$;
grant execute on function public.staff_booking_checked_in(uuid, uuid) to authenticated;
