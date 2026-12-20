-- Job cards (work orders), their lines, estimates with versions, and
-- line-item approvals.

create type public.job_status as enum (
  'draft', 'estimate_sent', 'in_progress', 'on_hold', 'awaiting_parts', 'ready',
  'delivered', 'invoiced', 'closed', 'returned', 'outsourced', 'reopened', 'cancelled'
);

-- ---------------------------------------------------------------------------
-- Job cards
-- ---------------------------------------------------------------------------
create table public.job_cards (
  id                uuid primary key default gen_random_uuid(),
  workshop_id       uuid not null references public.workshops (id) on delete cascade,
  job_no            text,  -- RO number
  customer_id       uuid not null,
  vehicle_id        uuid not null,
  status            public.job_status not null default 'draft',
  opened_at         timestamptz not null default now(),
  promised_at       timestamptz,
  delivered_at      timestamptz,
  vin_at_open       text,  -- snapshot of the VIN when the job was opened
  odometer_km       integer check (odometer_km >= 0),
  fuel_level_pct    smallint check (fuel_level_pct between 0 and 100),
  booking_type      text,
  department        text not null default 'GENERAL',
  bay               text,
  advisor_id        uuid,
  customer_remark   text,
  belongings        text,
  internal_notes    text,
  -- insurance (phase 2 expands this into claims)
  insurer_id        uuid references public.insurers (id),
  policy_no         text,
  policy_expiry_on  date,
  claim_no          text,
  claim_date        date,
  lpo_no            text,
  lpo_date          date,
  lpo_amount        numeric(12, 2),
  -- money, rupees
  total_amount      numeric(12, 2) not null default 0,
  received_amount   numeric(12, 2) not null default 0,
  due_amount        numeric(12, 2) generated always as (total_amount - received_amount) stored,
  source            public.record_source not null default 'carage',
  legacy_ref        text,
  legacy_payload    jsonb,
  created_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (id, workshop_id),
  unique (workshop_id, source, legacy_ref),
  foreign key (customer_id, workshop_id) references public.customers (id, workshop_id),
  foreign key (vehicle_id, workshop_id) references public.vehicles (id, workshop_id),
  foreign key (advisor_id, workshop_id) references public.employees (id, workshop_id)
);
create unique index job_cards_workshop_job_no_key on public.job_cards (workshop_id, job_no) where job_no is not null;
create index job_cards_vehicle_idx on public.job_cards (vehicle_id, opened_at desc);
create index job_cards_customer_idx on public.job_cards (customer_id);
create index job_cards_status_idx on public.job_cards (workshop_id, status);
create trigger job_cards_updated_at before update on public.job_cards
  for each row execute function public.set_updated_at();

-- Mandatory VIN: a new job card can't be opened on a vehicle without a VIN.
-- Imported history is exempt; those vehicles stay "VIN pending".
create or replace function public.job_cards_require_vin()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_vin text;
begin
  select v.vin into v_vin from public.vehicles v where v.id = new.vehicle_id;
  if new.source = 'carage' and v_vin is null then
    raise exception 'VIN required: capture the 17-character VIN for this vehicle before opening a job card'
      using errcode = 'check_violation';
  end if;
  new.vin_at_open := coalesce(new.vin_at_open, v_vin);
  return new;
end;
$$;
create trigger job_cards_require_vin before insert on public.job_cards
  for each row execute function public.job_cards_require_vin();

create table public.job_card_technicians (
  job_card_id  uuid not null,
  employee_id  uuid not null,
  workshop_id  uuid not null references public.workshops (id) on delete cascade,
  primary key (job_card_id, employee_id),
  foreign key (job_card_id, workshop_id) references public.job_cards (id, workshop_id) on delete cascade,
  foreign key (employee_id, workshop_id) references public.employees (id, workshop_id) on delete cascade
);

create table public.job_card_status_events (
  id           bigint generated always as identity primary key,
  workshop_id  uuid not null references public.workshops (id) on delete cascade,
  job_card_id  uuid not null,
  from_status  public.job_status,
  to_status    public.job_status not null,
  note         text,
  changed_by   uuid references auth.users (id) on delete set null,
  changed_at   timestamptz not null default now(),
  foreign key (job_card_id, workshop_id) references public.job_cards (id, workshop_id) on delete cascade
);
create index job_card_status_events_job_idx on public.job_card_status_events (job_card_id, changed_at);

create or replace function public.job_cards_log_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or old.status is distinct from new.status then
    insert into public.job_card_status_events (workshop_id, job_card_id, from_status, to_status, changed_by)
    values (new.workshop_id, new.id, case when tg_op = 'UPDATE' then old.status end, new.status, (select auth.uid()));
  end if;
  return new;
end;
$$;
create trigger job_cards_log_status after insert or update of status on public.job_cards
  for each row when (new.source = 'carage')
  execute function public.job_cards_log_status();

-- Final (billed) lines on a job card: labour and parts.
create table public.job_card_lines (
  id               uuid primary key default gen_random_uuid(),
  workshop_id      uuid not null references public.workshops (id) on delete cascade,
  job_card_id      uuid not null,
  line_type        public.line_type not null,
  labour_item_id   uuid,
  part_id          uuid,
  description      text not null,
  item_code        text,
  hsn_code         text,
  qty              numeric(12, 3) not null default 1,
  unit             text,
  rate             numeric(12, 2) not null default 0,
  discount_amount  numeric(12, 2) not null default 0,
  taxable_value    numeric(12, 2),
  tax_rate         numeric(5, 2) check (tax_rate between 0 and 100),
  tax_amount       numeric(12, 2) not null default 0,
  total            numeric(12, 2) not null default 0,
  invoice_no       text,
  invoice_date     date,
  line_date        date,
  remark           text,
  source           public.record_source not null default 'carage',
  created_at       timestamptz not null default now(),
  check (line_type = 'labour' or labour_item_id is null),
  check (line_type = 'part' or part_id is null),
  foreign key (job_card_id, workshop_id) references public.job_cards (id, workshop_id) on delete cascade,
  foreign key (labour_item_id, workshop_id) references public.labour_items (id, workshop_id),
  foreign key (part_id, workshop_id) references public.parts (id, workshop_id)
);
create index job_card_lines_job_idx on public.job_card_lines (job_card_id);
create index job_card_lines_part_idx on public.job_card_lines (part_id) where part_id is not null;
create index job_card_lines_labour_idx on public.job_card_lines (labour_item_id) where labour_item_id is not null;

-- ---------------------------------------------------------------------------
-- Estimates: every version kept; each line approved or refused on its own.
-- ---------------------------------------------------------------------------
create type public.estimate_status as enum ('draft', 'sent', 'partially_approved', 'approved', 'rejected', 'superseded');
create type public.approval_status as enum ('pending', 'approved', 'rejected');

create table public.estimates (
  id            uuid primary key default gen_random_uuid(),
  workshop_id   uuid not null references public.workshops (id) on delete cascade,
  job_card_id   uuid not null,
  version       integer not null check (version > 0),
  status        public.estimate_status not null default 'draft',
  -- unguessable token for the customer/surveyor approval link
  share_token   uuid not null unique default gen_random_uuid(),
  sent_at       timestamptz,
  notes         text,
  created_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, workshop_id),
  unique (job_card_id, version),
  foreign key (job_card_id, workshop_id) references public.job_cards (id, workshop_id) on delete cascade
);
create trigger estimates_updated_at before update on public.estimates
  for each row execute function public.set_updated_at();

create table public.estimate_lines (
  id              uuid primary key default gen_random_uuid(),
  workshop_id     uuid not null references public.workshops (id) on delete cascade,
  estimate_id     uuid not null,
  sort_order      integer not null default 0,
  line_type       public.line_type not null,
  labour_item_id  uuid,
  part_id         uuid,
  description     text not null,
  qty             numeric(12, 3) not null default 1,
  rate            numeric(12, 2) not null default 0,
  discount_amount numeric(12, 2) not null default 0,
  tax_rate        numeric(5, 2) check (tax_rate between 0 and 100),
  total           numeric(12, 2) not null default 0,
  status          public.approval_status not null default 'pending',
  refusal_reason  text,
  created_at      timestamptz not null default now(),
  unique (id, workshop_id),
  check (line_type = 'labour' or labour_item_id is null),
  check (line_type = 'part' or part_id is null),
  check (status <> 'rejected' or refusal_reason is not null),
  foreign key (estimate_id, workshop_id) references public.estimates (id, workshop_id) on delete cascade,
  foreign key (labour_item_id, workshop_id) references public.labour_items (id, workshop_id),
  foreign key (part_id, workshop_id) references public.parts (id, workshop_id)
);
create index estimate_lines_estimate_idx on public.estimate_lines (estimate_id, sort_order);

create type public.approver_type as enum ('customer', 'surveyor', 'manager');

-- Append-only decision log per estimate line.
create table public.approvals (
  id                uuid primary key default gen_random_uuid(),
  workshop_id       uuid not null references public.workshops (id) on delete cascade,
  estimate_line_id  uuid not null,
  approver_type     public.approver_type not null,
  approver_name     text,
  decision          public.approval_status not null check (decision <> 'pending'),
  reason            text,
  channel           text not null check (channel in ('whatsapp_link', 'in_person', 'phone', 'email')),
  recorded_by       uuid references auth.users (id) on delete set null,
  decided_at        timestamptz not null default now(),
  check (decision <> 'rejected' or reason is not null),
  foreign key (estimate_line_id, workshop_id) references public.estimate_lines (id, workshop_id) on delete cascade
);
create index approvals_line_idx on public.approvals (estimate_line_id, decided_at desc);
