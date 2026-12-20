-- Vehicle check-in: job numbers, check-in photos and the customer's signature.
--
-- * Job numbers continue the OKMechanic RO series per outlet (RO3894 -> RO3895),
--   handed out by a counter so two advisors never get the same number.
-- * Photos and the signature live in a private Storage bucket, job-media, under
--   <workshop_id>/<job_card_id>/. Who can read or add them follows the same
--   roles as the job card itself.
-- * open_job_card() opens the job card, records the odometer on the vehicle and
--   attaches the photos in one transaction. It runs as the caller, so row-level
--   security still decides whether they may.

-- ---------------------------------------------------------------------------
-- Job numbers
-- ---------------------------------------------------------------------------
create table public.workshop_counters (
  workshop_id  uuid not null references public.workshops (id) on delete cascade,
  name         text not null,
  value        bigint not null,
  primary key (workshop_id, name)
);
-- Written only through next_job_no(); nobody reads it directly.
alter table public.workshop_counters enable row level security;

create or replace function public.next_job_no(ws uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  n bigint;
begin
  if not public.has_workshop_role(ws, '{owner,manager,advisor,accounts}'::public.member_role[]) then
    raise exception 'Only front-office staff can open job cards' using errcode = 'insufficient_privilege';
  end if;
  -- First use in an outlet: carry on from the highest RO number already there.
  insert into public.workshop_counters (workshop_id, name, value)
  select ws, 'job_no', coalesce(max((substring(j.job_no from '^RO([0-9]{1,12})$'))::bigint), 0)
  from public.job_cards j
  where j.workshop_id = ws
  on conflict (workshop_id, name) do nothing;

  update public.workshop_counters
     set value = value + 1
   where workshop_id = ws and name = 'job_no'
  returning value into n;
  return 'RO' || n;
end;
$$;
revoke all on function public.next_job_no(uuid) from public, anon;
grant execute on function public.next_job_no(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Check-in details on the job card
-- ---------------------------------------------------------------------------
alter table public.job_cards
  add column checked_in_by          uuid references auth.users (id) on delete set null,
  add column checkin_signature_path text,
  add column checkin_signed_name    text,
  add column checkin_signed_at      timestamptz;

create type public.job_photo_kind as enum (
  'front', 'rear', 'left', 'right', 'odometer', 'interior', 'damage', 'other'
);

create table public.job_card_photos (
  id            uuid primary key default gen_random_uuid(),
  workshop_id   uuid not null references public.workshops (id) on delete cascade,
  job_card_id   uuid not null,
  kind          public.job_photo_kind not null,
  storage_path  text not null unique,
  caption       text,
  taken_by      uuid references auth.users (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  -- the file must sit in this job card's folder
  check (storage_path like workshop_id::text || '/' || job_card_id::text || '/%'),
  foreign key (job_card_id, workshop_id) references public.job_cards (id, workshop_id) on delete cascade
);
create index job_card_photos_job_idx on public.job_card_photos (job_card_id, created_at);

alter table public.job_card_photos enable row level security;
create policy "role read" on public.job_card_photos for select to authenticated
  using (public.has_workshop_role(workshop_id, '{owner,manager,advisor,accounts,viewer}'::public.member_role[]));
create policy "technician read assigned" on public.job_card_photos for select to authenticated
  using (public.has_workshop_role(workshop_id, '{technician}') and public.is_assigned_technician(job_card_id));
create policy "role insert" on public.job_card_photos for insert to authenticated
  with check (public.has_workshop_role(workshop_id, '{owner,manager,advisor}'::public.member_role[]));
create policy "role delete" on public.job_card_photos for delete to authenticated
  using (public.has_workshop_role(workshop_id, '{owner,manager}'::public.member_role[]));
grant select, insert, delete on public.job_card_photos to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Storage: private bucket, one folder per outlet and job card
-- ---------------------------------------------------------------------------
create or replace function public.try_uuid(value text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return value::uuid;
exception when others then
  return null;
end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-media', 'job-media', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "job media read" on storage.objects for select to authenticated
  using (
    bucket_id = 'job-media'
    and (
      public.has_workshop_role(public.try_uuid((storage.foldername(name))[1]),
        '{owner,manager,advisor,accounts,viewer}'::public.member_role[])
      or (
        public.has_workshop_role(public.try_uuid((storage.foldername(name))[1]), '{technician}')
        and public.is_assigned_technician(public.try_uuid((storage.foldername(name))[2]))
      )
    )
  );
create policy "job media upload" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'job-media'
    and public.has_workshop_role(public.try_uuid((storage.foldername(name))[1]),
      '{owner,manager,advisor}'::public.member_role[])
  );
create policy "job media delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'job-media'
    and public.has_workshop_role(public.try_uuid((storage.foldername(name))[1]),
      '{owner,manager}'::public.member_role[])
  );

-- ---------------------------------------------------------------------------
-- Open a job card at check-in
-- ---------------------------------------------------------------------------
-- p_photos: [{"kind": "front", "path": "<ws>/<job>/front-1.jpg"}, ...]
create or replace function public.open_job_card(
  p_id              uuid,
  p_vehicle_id      uuid,
  p_odometer_km     integer,
  p_fuel_level_pct  smallint,
  p_customer_remark text,
  p_belongings      text,
  p_promised_at     timestamptz,
  p_photos          jsonb,
  p_signature_path  text,
  p_signed_name     text
)
returns table (id uuid, job_no text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v record;
  new_no text;
  photo jsonb;
begin
  select ve.id, ve.workshop_id, ve.customer_id, ve.odometer_km
    into v
    from public.vehicles ve
   where ve.id = p_vehicle_id;
  if v.id is null then
    raise exception 'Vehicle not found' using errcode = 'no_data_found';
  end if;
  if v.customer_id is null then
    raise exception 'Add the owner before checking this vehicle in' using errcode = 'check_violation';
  end if;
  if p_signature_path is not null
     and p_signature_path not like v.workshop_id::text || '/' || p_id::text || '/%' then
    raise exception 'Signature file is not in this job card''s folder' using errcode = 'check_violation';
  end if;

  new_no := public.next_job_no(v.workshop_id);

  insert into public.job_cards (
    id, workshop_id, job_no, customer_id, vehicle_id, status, odometer_km, fuel_level_pct,
    customer_remark, belongings, promised_at, created_by, checked_in_by,
    checkin_signature_path, checkin_signed_name, checkin_signed_at
  ) values (
    p_id, v.workshop_id, new_no, v.customer_id, v.id, 'draft', p_odometer_km, p_fuel_level_pct,
    nullif(trim(p_customer_remark), ''), nullif(trim(p_belongings), ''), p_promised_at,
    (select auth.uid()), (select auth.uid()),
    p_signature_path, nullif(trim(p_signed_name), ''),
    case when p_signature_path is not null then now() end
  );

  -- Keep the vehicle's last known reading, never winding it back.
  if p_odometer_km is not null and (v.odometer_km is null or p_odometer_km >= v.odometer_km) then
    update public.vehicles
       set odometer_km = p_odometer_km,
           odometer_recorded_on = (now() at time zone 'Asia/Kolkata')::date
     where vehicles.id = v.id;
  end if;

  for photo in select * from jsonb_array_elements(coalesce(p_photos, '[]'::jsonb)) loop
    insert into public.job_card_photos (workshop_id, job_card_id, kind, storage_path)
    values (v.workshop_id, p_id, (photo ->> 'kind')::public.job_photo_kind, photo ->> 'path');
  end loop;

  return query select p_id, new_no;
end;
$$;
revoke all on function public.open_job_card(uuid, uuid, integer, smallint, text, text, timestamptz, jsonb, text, text) from public, anon;
grant execute on function public.open_job_card(uuid, uuid, integer, smallint, text, text, timestamptz, jsonb, text, text) to authenticated;

-- The status log is written by a trigger on job_cards. Staff have no insert
-- rights on the log itself, so the trigger runs as its owner.
alter function public.job_cards_log_status() security definer;
