-- Owners (customers) and vehicles. VIN is mandatory for new vehicles; vehicles
-- imported from OKMechanic have no VIN and carry vin_status = 'pending' until
-- the advisor captures it at the next visit.

-- ---------------------------------------------------------------------------
-- VIN helpers
-- ---------------------------------------------------------------------------
-- 17 characters, digits and capitals, never I, O or Q (ISO 3779).
create or replace function public.vin_is_well_formed(vin text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select vin ~ '^[A-HJ-NPR-Z0-9]{17}$';
$$;

-- North American check digit (position 9). Many Indian VINs don't use it, so
-- this is advisory: the app warns on a mismatch, the database doesn't reject.
create or replace function public.vin_check_digit_valid(vin text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  translit constant text := '0123456789.ABCDEFGH..JKLMN.P.R..STUVWXYZ';
  vals     constant int[] := array[0,1,2,3,4,5,6,7,8,9,0,1,2,3,4,5,6,7,8,0,0,1,2,3,4,5,0,7,0,9,0,0,2,3,4,5,6,7,8,9];
  weights  constant int[] := array[8,7,6,5,4,3,2,10,0,9,8,7,6,5,4,3,2];
  total int := 0;
  ch text;
  pos int;
  expected text;
begin
  if not public.vin_is_well_formed(vin) then
    return false;
  end if;
  for i in 1..17 loop
    ch := substr(vin, i, 1);
    pos := strpos(translit, ch);
    total := total + vals[pos] * weights[i];
  end loop;
  expected := case when total % 11 = 10 then 'X' else (total % 11)::text end;
  return substr(vin, 9, 1) = expected;
end;
$$;

-- Indian registration numbers: standard (TN38AX0174) and Bharat series (24BH7640F).
create or replace function public.registration_is_standard(reg text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select reg ~ '^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{1,4}$'
      or reg ~ '^[0-9]{2}BH[0-9]{4}[A-Z]{1,2}$';
$$;

-- ---------------------------------------------------------------------------
-- Customers (vehicle owners)
-- ---------------------------------------------------------------------------
create table public.customers (
  id             uuid primary key default gen_random_uuid(),
  workshop_id    uuid not null references public.workshops (id) on delete cascade,
  customer_type  public.customer_type not null default 'individual',
  name           text not null,
  company_name   text,
  -- normalised 10-digit Indian mobile; null when the source number is unusable
  phone          text check (phone is null or phone ~ '^[6-9][0-9]{9}$'),
  phone_raw      text,
  email          extensions.citext,
  address        text,
  gstin          text,
  whatsapp_opt_in boolean not null default false,
  notes          text,
  source         public.record_source not null default 'carage',
  legacy_ref     text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (id, workshop_id),
  unique (workshop_id, source, legacy_ref)
);
-- Customers are merged by phone number within a workshop.
create unique index customers_workshop_phone_key on public.customers (workshop_id, phone) where phone is not null;
create index customers_name_trgm_idx on public.customers using gin (name extensions.gin_trgm_ops);
create trigger customers_updated_at before update on public.customers
  for each row execute function public.set_updated_at();

-- Consent log (DPDP Act). Append-only: the latest row per purpose wins.
create type public.consent_purpose as enum ('service_updates', 'reminders', 'marketing', 'data_sharing');

create table public.customer_consents (
  id            uuid primary key default gen_random_uuid(),
  workshop_id   uuid not null references public.workshops (id) on delete cascade,
  customer_id   uuid not null,
  purpose       public.consent_purpose not null,
  granted       boolean not null,
  channel       text not null check (channel in ('counter', 'whatsapp_link', 'drvyn_app', 'phone', 'paper')),
  recorded_by   uuid references auth.users (id) on delete set null,
  recorded_at   timestamptz not null default now(),
  foreign key (customer_id, workshop_id) references public.customers (id, workshop_id) on delete cascade
);
create index customer_consents_customer_idx on public.customer_consents (customer_id, purpose, recorded_at desc);

-- ---------------------------------------------------------------------------
-- Vehicles
-- ---------------------------------------------------------------------------
create table public.vehicles (
  id                        uuid primary key default gen_random_uuid(),
  workshop_id               uuid not null references public.workshops (id) on delete cascade,
  customer_id               uuid,  -- current owner
  registration_no           text not null check (registration_no ~ '^[A-Z0-9]+$'),
  registration_raw          text,
  registration_is_standard  boolean generated always as (public.registration_is_standard(registration_no)) stored,
  vin                       text check (vin is null or public.vin_is_well_formed(vin)),
  vin_status                public.vin_status not null default 'captured',
  vin_captured_at           timestamptz,
  vin_captured_by           uuid references auth.users (id) on delete set null,
  make_id                   uuid references public.vehicle_makes (id),
  model_id                  uuid references public.vehicle_models (id),
  variant_id                uuid references public.vehicle_variants (id),
  make_text                 text,   -- as written in the source, kept for review
  model_text                text,
  fuel_type                 public.fuel_type,
  transmission              text,
  manufacture_year          smallint check (manufacture_year between 1950 and 2100),
  colour                    text,
  engine_no                 text,
  odometer_km               integer check (odometer_km >= 0),
  odometer_recorded_on      date,
  next_service_due_on       date,
  insurance_expiry_on       date,
  puc_expiry_on             date,
  needs_review              boolean not null default false,
  review_notes              text,
  source                    public.record_source not null default 'carage',
  legacy_ref                text,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  -- VIN is mandatory except while pending on an imported vehicle.
  constraint vehicles_vin_required check ((vin is null) = (vin_status = 'pending')),
  constraint vehicles_pending_only_for_imports check (vin_status <> 'pending' or source <> 'carage'),
  unique (id, workshop_id),
  unique (workshop_id, registration_no),
  unique (workshop_id, source, legacy_ref),
  foreign key (customer_id, workshop_id) references public.customers (id, workshop_id) on delete set null (customer_id)
);
create unique index vehicles_workshop_vin_key on public.vehicles (workshop_id, vin) where vin is not null;
create index vehicles_customer_idx on public.vehicles (customer_id);
create index vehicles_vin_pending_idx on public.vehicles (workshop_id) where vin_status = 'pending';
create trigger vehicles_updated_at before update on public.vehicles
  for each row execute function public.set_updated_at();

-- Stamp who/when on VIN capture.
create or replace function public.vehicles_stamp_vin()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.vin is not null and (tg_op = 'INSERT' or old.vin is distinct from new.vin) then
    new.vin_captured_at := coalesce(new.vin_captured_at, now());
    new.vin_captured_by := coalesce(new.vin_captured_by, (select auth.uid()));
    if new.vin_status = 'pending' then
      new.vin_status := 'captured';
    end if;
  end if;
  return new;
end;
$$;
create trigger vehicles_stamp_vin before insert or update of vin on public.vehicles
  for each row execute function public.vehicles_stamp_vin();
