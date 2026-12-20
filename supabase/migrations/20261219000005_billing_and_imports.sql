-- Invoices, payments, and the bookkeeping tables for data imports.

create type public.payment_method as enum ('cash', 'upi', 'card', 'bank_transfer', 'cheque', 'insurer', 'legacy_import', 'other');

create table public.invoices (
  id            uuid primary key default gen_random_uuid(),
  workshop_id   uuid not null references public.workshops (id) on delete cascade,
  job_card_id   uuid not null,
  -- OKMechanic restarts numbering each financial year, so the number alone isn't unique.
  invoice_no    text not null,
  invoice_date  date not null,
  total_amount  numeric(12, 2) not null default 0,
  tax_amount    numeric(12, 2) not null default 0,
  source        public.record_source not null default 'carage',
  created_at    timestamptz not null default now(),
  unique (id, workshop_id),
  unique (workshop_id, invoice_no, invoice_date),
  foreign key (job_card_id, workshop_id) references public.job_cards (id, workshop_id) on delete cascade
);
create index invoices_job_idx on public.invoices (job_card_id);

create table public.payments (
  id            uuid primary key default gen_random_uuid(),
  workshop_id   uuid not null references public.workshops (id) on delete cascade,
  job_card_id   uuid not null,
  invoice_id    uuid,
  amount        numeric(12, 2) not null check (amount <> 0),
  method        public.payment_method not null,
  reference     text,
  paid_on       date not null default current_date,
  received_by   uuid references auth.users (id) on delete set null,
  source        public.record_source not null default 'carage',
  created_at    timestamptz not null default now(),
  foreign key (job_card_id, workshop_id) references public.job_cards (id, workshop_id) on delete cascade,
  foreign key (invoice_id, workshop_id) references public.invoices (id, workshop_id) on delete set null (invoice_id)
);
create index payments_job_idx on public.payments (job_card_id);

-- ---------------------------------------------------------------------------
-- Imports
-- ---------------------------------------------------------------------------
create table public.import_runs (
  id            uuid primary key default gen_random_uuid(),
  workshop_id   uuid not null references public.workshops (id) on delete cascade,
  source        public.record_source not null,
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  stats         jsonb not null default '{}',
  file_checksums jsonb not null default '{}',
  unique (id, workshop_id)
);

-- Rows the importer couldn't take as-is (bad plates, invalid phones,
-- unmatched lines). Shown to the advisor for cleanup.
create table public.import_issues (
  id             bigint generated always as identity primary key,
  workshop_id    uuid not null references public.workshops (id) on delete cascade,
  import_run_id  uuid not null,
  entity         text not null,
  legacy_ref     text,
  issue_code     text not null,
  severity       text not null default 'warning' check (severity in ('info', 'warning', 'error')),
  detail         jsonb not null default '{}',
  resolved_at    timestamptz,
  resolved_by    uuid references auth.users (id) on delete set null,
  foreign key (import_run_id, workshop_id) references public.import_runs (id, workshop_id) on delete cascade
);
create index import_issues_open_idx on public.import_issues (workshop_id, issue_code) where resolved_at is null;
