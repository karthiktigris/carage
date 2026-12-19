-- Masters. Vehicle catalogue and insurers are shared across all workshops
-- (one spelling each); employees, suppliers, parts and labour are per workshop.

-- ---------------------------------------------------------------------------
-- Vehicle catalogue (global)
-- ---------------------------------------------------------------------------
create table public.vehicle_makes (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  created_at  timestamptz not null default now()
);

-- Free-text spellings seen in the field ("MARUTI", "Cheverolet") -> one make.
create table public.vehicle_make_aliases (
  alias    extensions.citext primary key,
  make_id  uuid not null references public.vehicle_makes (id) on delete cascade
);

create table public.vehicle_models (
  id           uuid primary key default gen_random_uuid(),
  make_id      uuid not null references public.vehicle_makes (id) on delete restrict,
  name         text not null,
  body_type    text,
  -- false for models created from imported free text that still need review
  is_verified  boolean not null default true,
  created_at   timestamptz not null default now(),
  unique (make_id, name)
);

create table public.vehicle_model_aliases (
  make_id   uuid not null references public.vehicle_makes (id) on delete cascade,
  alias     extensions.citext not null,
  model_id  uuid not null references public.vehicle_models (id) on delete cascade,
  primary key (make_id, alias)
);

create table public.vehicle_variants (
  id            uuid primary key default gen_random_uuid(),
  model_id      uuid not null references public.vehicle_models (id) on delete restrict,
  name          text not null,
  fuel_type     public.fuel_type,
  transmission  text check (transmission in ('manual', 'automatic', 'amt', 'cvt', 'dct', 'other')),
  year_from     smallint check (year_from between 1950 and 2100),
  year_to       smallint check (year_to between 1950 and 2100),
  created_at    timestamptz not null default now(),
  unique (model_id, name, fuel_type)
);

-- ---------------------------------------------------------------------------
-- Insurers (global, one spelling each)
-- ---------------------------------------------------------------------------
create type public.claim_submission_mode as enum ('email', 'portal', 'api', 'unknown');

create table public.insurers (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null unique,
  short_name            text,
  submission_mode       public.claim_submission_mode not null default 'unknown',
  claim_email           text,
  claim_cc              text[] not null default '{}',
  claim_subject_format  text,
  required_documents    text[] not null default '{}',
  max_attachment_mb     integer check (max_attachment_mb > 0),
  portal_url            text,
  is_active             boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create trigger insurers_updated_at before update on public.insurers
  for each row execute function public.set_updated_at();

create table public.insurer_aliases (
  alias       extensions.citext primary key,
  insurer_id  uuid not null references public.insurers (id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Per-workshop masters
-- ---------------------------------------------------------------------------
create table public.employees (
  id           uuid primary key default gen_random_uuid(),
  workshop_id  uuid not null references public.workshops (id) on delete cascade,
  user_id      uuid references auth.users (id) on delete set null,
  name         text not null,
  role         text not null default 'technician'
               check (role in ('owner', 'manager', 'advisor', 'technician', 'accounts', 'helper', 'other')),
  phone        text,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, workshop_id)
);
create index employees_workshop_idx on public.employees (workshop_id);
create trigger employees_updated_at before update on public.employees
  for each row execute function public.set_updated_at();

create table public.suppliers (
  id           uuid primary key default gen_random_uuid(),
  workshop_id  uuid not null references public.workshops (id) on delete cascade,
  name         text not null,
  supplier_type text check (supplier_type in ('dealer', 'distributor', 'stockist', 'other')),
  phone        text,
  whatsapp     text,
  gstin        text,
  city         text,
  billing_software text,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (workshop_id, name)
);
create trigger suppliers_updated_at before update on public.suppliers
  for each row execute function public.set_updated_at();

create table public.parts (
  id              uuid primary key default gen_random_uuid(),
  workshop_id     uuid not null references public.workshops (id) on delete cascade,
  name            text not null,
  item_code       text,
  oem_part_no     text,
  category        text,
  hsn_code        text,
  tax_rate        numeric(5, 2) check (tax_rate between 0 and 100),
  purchase_price  numeric(12, 2) check (purchase_price >= 0),
  sale_price      numeric(12, 2) check (sale_price >= 0),
  unit            text not null default 'UNT',
  brand           text,
  description     text,
  location        text,
  stock_qty       numeric(12, 3) not null default 0,
  low_stock_qty   numeric(12, 3) not null default 0,
  is_active       boolean not null default true,
  source          public.record_source not null default 'carage',
  legacy_ref      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, workshop_id),
  unique (workshop_id, source, legacy_ref)
);
create index parts_workshop_code_idx on public.parts (workshop_id, item_code);
create index parts_name_trgm_idx on public.parts using gin (name extensions.gin_trgm_ops);
create trigger parts_updated_at before update on public.parts
  for each row execute function public.set_updated_at();

-- Which vehicles a part fits. Grows from job cards; the core of the VIN-to-part moat.
create table public.part_fitments (
  id           uuid primary key default gen_random_uuid(),
  workshop_id  uuid not null references public.workshops (id) on delete cascade,
  part_id      uuid not null,
  make_id      uuid not null references public.vehicle_makes (id),
  model_id     uuid references public.vehicle_models (id),
  variant_id   uuid references public.vehicle_variants (id),
  source       text not null default 'job_card' check (source in ('job_card', 'supplier', 'catalog', 'manual')),
  confidence   numeric(3, 2) not null default 1 check (confidence between 0 and 1),
  created_at   timestamptz not null default now(),
  foreign key (part_id, workshop_id) references public.parts (id, workshop_id) on delete cascade,
  unique nulls not distinct (part_id, make_id, model_id, variant_id)
);

create table public.labour_items (
  id              uuid primary key default gen_random_uuid(),
  workshop_id     uuid not null references public.workshops (id) on delete cascade,
  name            text not null,
  operation_code  text,
  hsn_code        text,
  tax_rate        numeric(5, 2) check (tax_rate between 0 and 100),
  rate            numeric(12, 2) check (rate >= 0),
  standard_hours  numeric(6, 2) check (standard_hours >= 0),
  is_active       boolean not null default true,
  source          public.record_source not null default 'carage',
  legacy_ref      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, workshop_id),
  unique (workshop_id, source, legacy_ref)
);
create index labour_items_name_trgm_idx on public.labour_items using gin (name extensions.gin_trgm_ops);
create trigger labour_items_updated_at before update on public.labour_items
  for each row execute function public.set_updated_at();
