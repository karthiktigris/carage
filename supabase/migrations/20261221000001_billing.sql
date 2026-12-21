-- Parts and labour on job cards, estimates with customer approval, GST
-- invoices, payments and stock.
--
-- * Amounts. A line's taxable value, GST and total are worked out here, by
--   gst_line_amounts(), never trusted from the app. Parts are priced like
--   OKMechanic's parts master, GST included (MRP); labour is priced before GST.
--   Each line says which (price_includes_tax).
-- * Estimates. Each version is a set of proposed lines (version 2 onwards is
--   usually additional work). Lines are edited only while the estimate is a
--   draft. Approving a line, at the counter or through the customer's link,
--   copies it onto the job card. Refusing one needs a reason.
-- * Invoices. issue_invoice() numbers the invoice per financial year
--   (INV/26-27/0001), snapshots the bill-to details and every line with its
--   CGST/SGST or IGST split, rounds to the rupee and takes parts out of stock.
--   An issued invoice locks the job card's lines; cancel_invoice() is the only
--   way back and keeps the cancelled invoice on record.
-- * Payments update the job card's received amount, so its due amount is live.
-- * Imported OKMechanic rows (source = 'okmechanic') are left exactly as imported.

-- ---------------------------------------------------------------------------
-- Outlet billing settings
-- ---------------------------------------------------------------------------
alter table public.workshops
  add column state_code     text check (state_code is null or state_code ~ '^[0-9]{2}$'),
  add column invoice_prefix text not null default 'INV' check (invoice_prefix ~ '^[A-Z0-9]{1,5}$'),
  add column upi_id         text,
  add column bank_details   text,
  add column invoice_terms  text;

-- The outlet's GST state: from its GSTIN, else the state code set by hand.
create or replace function public.workshop_state_code(ws uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(left(w.gstin, 2), w.state_code) from public.workshops w where w.id = ws;
$$;

-- ---------------------------------------------------------------------------
-- Line amounts
-- ---------------------------------------------------------------------------
-- gross = qty x rate - discount. When the rate includes GST the gross is the
-- total and the taxable value is backed out of it; otherwise GST is added on.
-- Mirrored in src/lib/billing/gst.ts for the live preview; this one decides.
create or replace function public.gst_line_amounts(
  p_qty numeric, p_rate numeric, p_discount numeric, p_tax_rate numeric, p_includes boolean,
  out taxable numeric, out tax numeric, out total numeric
)
language plpgsql
immutable
set search_path = ''
as $$
declare
  t numeric := coalesce(p_tax_rate, 0);
  gross numeric := round(coalesce(p_qty, 0) * coalesce(p_rate, 0), 2) - coalesce(p_discount, 0);
begin
  if coalesce(p_includes, false) then
    taxable := round(gross * 100 / (100 + t), 2);
    tax := gross - taxable;
    total := gross;
  else
    taxable := gross;
    tax := round(gross * t / 100, 2);
    total := taxable + tax;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Job card lines: the work and parts that will be billed
-- ---------------------------------------------------------------------------
alter table public.job_card_lines
  add column price_includes_tax boolean not null default false,
  add column sort_order        integer not null default 0,
  add column estimate_line_id  uuid,
  add column added_by          uuid references auth.users (id) on delete set null default auth.uid(),
  add column updated_at        timestamptz not null default now(),
  add constraint job_card_lines_qty_positive check (source <> 'carage' or qty > 0),
  add constraint job_card_lines_rate_not_negative check (source <> 'carage' or rate >= 0),
  add constraint job_card_lines_discount_not_negative check (source <> 'carage' or discount_amount >= 0);

alter table public.estimate_lines
  add column price_includes_tax boolean not null default false,
  add column hsn_code           text,
  add column item_code          text,
  add column unit               text,
  add column taxable_value      numeric(12, 2) not null default 0,
  add column tax_amount         numeric(12, 2) not null default 0,
  add constraint estimate_lines_qty_positive check (qty > 0),
  add constraint estimate_lines_rate_not_negative check (rate >= 0),
  add constraint estimate_lines_discount_not_negative check (discount_amount >= 0);

alter table public.job_card_lines
  add constraint job_card_lines_estimate_line_fkey
  foreign key (estimate_line_id, workshop_id) references public.estimate_lines (id, workshop_id) on delete set null (estimate_line_id);
create index job_card_lines_estimate_line_idx on public.job_card_lines (estimate_line_id) where estimate_line_id is not null;

create trigger job_card_lines_updated_at before update on public.job_card_lines
  for each row execute function public.set_updated_at();

create or replace function public.lines_compute_amounts()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  a record;
begin
  if coalesce(to_jsonb(new) ->> 'source', 'carage') <> 'carage' then
    return new;  -- imported lines keep OKMechanic's figures
  end if;
  if new.discount_amount > round(new.qty * new.rate, 2) then
    raise exception 'The discount is more than the line amount' using errcode = 'check_violation';
  end if;
  select * into a from public.gst_line_amounts(new.qty, new.rate, new.discount_amount, new.tax_rate, new.price_includes_tax);
  new.taxable_value := a.taxable;
  new.tax_amount := a.tax;
  new.total := a.total;
  return new;
end;
$$;
create trigger job_card_lines_compute_amounts before insert or update on public.job_card_lines
  for each row execute function public.lines_compute_amounts();
create trigger estimate_lines_compute_amounts before insert or update on public.estimate_lines
  for each row execute function public.lines_compute_amounts();

-- ---------------------------------------------------------------------------
-- Invoices
-- ---------------------------------------------------------------------------
alter table public.invoices
  add column status            text not null default 'issued' check (status in ('issued', 'cancelled')),
  add column bill_to_name      text,
  add column bill_to_gstin     text check (bill_to_gstin is null or bill_to_gstin ~ '^[0-9]{2}[A-Z0-9]{13}$'),
  add column bill_to_address   text,
  add column bill_to_phone     text,
  add column registration_no   text,
  add column vehicle_name      text,
  add column vin               text,
  add column odometer_km       integer,
  add column supplier_state    text,
  add column place_of_supply   text,
  add column taxable_amount    numeric(12, 2) not null default 0,
  add column cgst_amount       numeric(12, 2) not null default 0,
  add column sgst_amount       numeric(12, 2) not null default 0,
  add column igst_amount       numeric(12, 2) not null default 0,
  add column round_off         numeric(12, 2) not null default 0,
  add column notes             text,
  add column created_by        uuid references auth.users (id) on delete set null,
  add column cancelled_at      timestamptz,
  add column cancelled_by      uuid references auth.users (id) on delete set null,
  add column cancel_reason     text,
  add constraint invoices_cancel_reason check (status <> 'cancelled' or cancel_reason is not null);

-- One live Carage invoice per job card; Carage numbers are unique per outlet.
create unique index invoices_one_issued_per_job on public.invoices (job_card_id) where source = 'carage' and status = 'issued';
create unique index invoices_carage_no_key on public.invoices (workshop_id, invoice_no) where source = 'carage';
create index invoices_workshop_date_idx on public.invoices (workshop_id, invoice_date desc);

-- The invoice as issued: a frozen copy of each line with its tax split.
create table public.invoice_lines (
  id                 uuid primary key default gen_random_uuid(),
  workshop_id        uuid not null references public.workshops (id) on delete cascade,
  invoice_id         uuid not null,
  sort_order         integer not null default 0,
  line_type          public.line_type not null,
  part_id            uuid,
  labour_item_id     uuid,
  description        text not null,
  hsn_code           text,
  qty                numeric(12, 3) not null,
  unit               text,
  rate               numeric(12, 2) not null,
  price_includes_tax boolean not null,
  discount_amount    numeric(12, 2) not null default 0,
  taxable_value      numeric(12, 2) not null,
  tax_rate           numeric(5, 2) not null default 0,
  cgst_amount        numeric(12, 2) not null default 0,
  sgst_amount        numeric(12, 2) not null default 0,
  igst_amount        numeric(12, 2) not null default 0,
  total              numeric(12, 2) not null,
  foreign key (invoice_id, workshop_id) references public.invoices (id, workshop_id) on delete cascade,
  foreign key (part_id, workshop_id) references public.parts (id, workshop_id),
  foreign key (labour_item_id, workshop_id) references public.labour_items (id, workshop_id)
);
create index invoice_lines_invoice_idx on public.invoice_lines (invoice_id, sort_order);

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------
alter table public.payments alter column received_by set default auth.uid();
alter table public.payments add column note text;
create index payments_workshop_paid_on_idx on public.payments (workshop_id, paid_on desc);

-- A payment on a Carage job card attaches to its live invoice, if there is one.
create or replace function public.payments_attach_invoice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.invoice_id is null then
    select i.id into new.invoice_id
      from public.invoices i
     where i.job_card_id = new.job_card_id and i.source = 'carage' and i.status = 'issued';
  end if;
  return new;
end;
$$;
create trigger payments_attach_invoice before insert on public.payments
  for each row when (new.source = 'carage') execute function public.payments_attach_invoice();

-- Keep the job card's received amount equal to its payments.
create or replace function public.payments_update_job()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  job uuid := coalesce(new.job_card_id, old.job_card_id);
begin
  update public.job_cards j
     set received_amount = (select coalesce(sum(p.amount), 0) from public.payments p where p.job_card_id = job)
   where j.id = job and j.source = 'carage';
  return null;
end;
$$;
create trigger payments_update_job after insert or update or delete on public.payments
  for each row execute function public.payments_update_job();

-- ---------------------------------------------------------------------------
-- Stock
-- ---------------------------------------------------------------------------
create table public.part_stock_movements (
  id           bigint generated always as identity primary key,
  workshop_id  uuid not null references public.workshops (id) on delete cascade,
  part_id      uuid not null,
  qty_change   numeric(12, 3) not null check (qty_change <> 0),
  reason       text not null check (reason in ('invoice', 'invoice_cancelled', 'purchase', 'adjustment')),
  invoice_id   uuid,
  note         text,
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  foreign key (part_id, workshop_id) references public.parts (id, workshop_id) on delete cascade,
  foreign key (invoice_id, workshop_id) references public.invoices (id, workshop_id) on delete set null (invoice_id)
);
create index part_stock_movements_part_idx on public.part_stock_movements (part_id, created_at desc);

create or replace function public.part_stock_movements_apply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.parts set stock_qty = stock_qty + new.qty_change where id = new.part_id;
  return null;
end;
$$;
create trigger part_stock_movements_apply after insert on public.part_stock_movements
  for each row execute function public.part_stock_movements_apply();

-- ---------------------------------------------------------------------------
-- Locks
-- ---------------------------------------------------------------------------
-- An issued invoice freezes the job card's lines.
create or replace function public.job_card_lines_lock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  job uuid := coalesce(new.job_card_id, old.job_card_id);
begin
  if coalesce(new.source, old.source) = 'carage' and exists (
    select 1 from public.invoices i where i.job_card_id = job and i.source = 'carage' and i.status = 'issued'
  ) then
    raise exception 'This job card has been invoiced. Cancel the invoice to change its work and parts.'
      using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger job_card_lines_lock before insert or update or delete on public.job_card_lines
  for each row execute function public.job_card_lines_lock();

-- Estimate lines change only while the estimate is a draft; after that only
-- their approval status moves.
create or replace function public.estimate_lines_lock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  st public.estimate_status;
begin
  select e.status into st from public.estimates e where e.id = coalesce(new.estimate_id, old.estimate_id);
  if st is null or st = 'draft' then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE'
     and (to_jsonb(new) - array['status', 'refusal_reason']) = (to_jsonb(old) - array['status', 'refusal_reason']) then
    return new;
  end if;
  raise exception 'This estimate has been sent. Start a new estimate for further work.' using errcode = 'check_violation';
end;
$$;
create trigger estimate_lines_lock before insert or update or delete on public.estimate_lines
  for each row execute function public.estimate_lines_lock();

-- ---------------------------------------------------------------------------
-- Estimate approval
-- ---------------------------------------------------------------------------
-- p_decisions: [{"line": "<estimate line id>", "decision": "approved" | "rejected", "reason": "..."}]
-- Only pending lines are decided. Approved lines are copied onto the job card.
-- Internal: called by decide_estimate() and decide_estimate_by_token().
create or replace function public.apply_estimate_decisions(
  p_estimate      uuid,
  p_decisions     jsonb,
  p_approver_type public.approver_type,
  p_approver_name text,
  p_channel       text,
  p_recorded_by   uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  est record;
  d jsonb;
  l record;
  decision public.approval_status;
  reason text;
  next_sort integer;
  n_pending integer;
  n_approved integer;
  n_rejected integer;
begin
  select * into est from public.estimates where id = p_estimate for update;
  if est.id is null then
    raise exception 'Estimate not found' using errcode = 'no_data_found';
  end if;
  if est.status <> 'sent' then
    raise exception 'This estimate is not waiting for approval' using errcode = 'check_violation';
  end if;

  select coalesce(max(sort_order), 0) into next_sort from public.job_card_lines where job_card_id = est.job_card_id;

  for d in select * from jsonb_array_elements(coalesce(p_decisions, '[]'::jsonb)) loop
    select * into l from public.estimate_lines
     where id = public.try_uuid(d ->> 'line') and estimate_id = est.id and status = 'pending';
    if l.id is null then
      continue;
    end if;
    decision := (d ->> 'decision')::public.approval_status;
    if decision = 'pending' then
      continue;
    end if;
    reason := nullif(trim(d ->> 'reason'), '');
    if decision = 'rejected' and reason is null then
      if p_approver_type = 'customer' and p_channel = 'whatsapp_link' then
        reason := 'Declined by the customer';
      else
        raise exception 'Give a reason for each refused line' using errcode = 'check_violation';
      end if;
    end if;

    update public.estimate_lines set status = decision, refusal_reason = reason where id = l.id;
    insert into public.approvals (workshop_id, estimate_line_id, approver_type, approver_name, decision, reason, channel, recorded_by)
    values (est.workshop_id, l.id, p_approver_type, nullif(trim(p_approver_name), ''), decision, reason, p_channel, p_recorded_by);

    if decision = 'approved' then
      next_sort := next_sort + 1;
      insert into public.job_card_lines (
        workshop_id, job_card_id, line_type, labour_item_id, part_id, description, item_code, hsn_code,
        qty, unit, rate, discount_amount, tax_rate, price_includes_tax, sort_order, estimate_line_id, added_by
      ) values (
        est.workshop_id, est.job_card_id, l.line_type, l.labour_item_id, l.part_id, l.description, l.item_code, l.hsn_code,
        l.qty, l.unit, l.rate, l.discount_amount, l.tax_rate, l.price_includes_tax, next_sort, l.id, p_recorded_by
      );
    end if;
  end loop;

  select count(*) filter (where status = 'pending'),
         count(*) filter (where status = 'approved'),
         count(*) filter (where status = 'rejected')
    into n_pending, n_approved, n_rejected
    from public.estimate_lines where estimate_id = est.id;

  update public.estimates
     set status = case
           when n_pending > 0 then est.status
           when n_rejected = 0 then 'approved'
           when n_approved = 0 then 'rejected'
           else 'partially_approved'
         end::public.estimate_status
   where id = est.id;

  -- All answered: the car goes back to work.
  if n_pending = 0 then
    update public.job_cards set status = 'in_progress'
     where id = est.job_card_id and status = 'estimate_sent'
       and not exists (
         select 1 from public.estimates e2
          where e2.job_card_id = est.job_card_id and e2.id <> est.id and e2.status = 'sent'
       );
  end if;
end;
$$;
revoke all on function public.apply_estimate_decisions(uuid, jsonb, public.approver_type, text, text, uuid) from public, anon, authenticated;

-- Staff record an approval given at the counter, by phone or by email.
create or replace function public.decide_estimate(
  p_estimate      uuid,
  p_decisions     jsonb,
  p_approver_type public.approver_type,
  p_approver_name text,
  p_channel       text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws uuid;
begin
  select workshop_id into ws from public.estimates where id = p_estimate;
  if ws is null or not public.has_workshop_role(ws, '{owner,manager,advisor}'::public.member_role[]) then
    raise exception 'Only the owner, managers and advisors can record approvals' using errcode = 'insufficient_privilege';
  end if;
  if p_channel not in ('in_person', 'phone', 'email', 'whatsapp_link') then
    raise exception 'Unknown approval channel' using errcode = 'check_violation';
  end if;
  perform public.apply_estimate_decisions(p_estimate, p_decisions, p_approver_type, p_approver_name, p_channel, (select auth.uid()));
end;
$$;
revoke all on function public.decide_estimate(uuid, jsonb, public.approver_type, text, text) from public, anon;
grant execute on function public.decide_estimate(uuid, jsonb, public.approver_type, text, text) to authenticated;

-- The customer's approval page (no sign-in): what the link shows.
create or replace function public.estimate_for_customer(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', e.id,
    'version', e.version,
    'status', e.status,
    'sentAt', e.sent_at,
    'notes', e.notes,
    'workshop', jsonb_build_object('name', w.name, 'phone', w.phone, 'address', w.address, 'city', w.city),
    'jobNo', j.job_no,
    'registrationNo', v.registration_no,
    'vehicleName', nullif(trim(concat_ws(' ', coalesce(mk.name, v.make_text), coalesce(md.name, v.model_text))), ''),
    'customerName', c.name,
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', l.id, 'type', l.line_type, 'description', l.description, 'qty', l.qty, 'unit', l.unit,
               'taxRate', l.tax_rate, 'total', l.total, 'status', l.status, 'reason', l.refusal_reason
             ) order by l.sort_order, l.created_at)
        from public.estimate_lines l where l.estimate_id = e.id
    ), '[]'::jsonb)
  )
  from public.estimates e
  join public.job_cards j on j.id = e.job_card_id
  join public.workshops w on w.id = e.workshop_id
  join public.vehicles v on v.id = j.vehicle_id
  left join public.vehicle_makes mk on mk.id = v.make_id
  left join public.vehicle_models md on md.id = v.model_id
  left join public.customers c on c.id = j.customer_id
  where e.share_token = p_token and e.status not in ('draft', 'superseded');
$$;
revoke all on function public.estimate_for_customer(uuid) from public;
grant execute on function public.estimate_for_customer(uuid) to anon, authenticated;

-- The customer approves or declines lines through the link.
create or replace function public.decide_estimate_by_token(p_token uuid, p_decisions jsonb, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  est uuid;
begin
  select id into est from public.estimates where share_token = p_token and status = 'sent';
  if est is null then
    raise exception 'This estimate is no longer waiting for approval' using errcode = 'check_violation';
  end if;
  perform public.apply_estimate_decisions(est, p_decisions, 'customer', p_name, 'whatsapp_link', null);
  return public.estimate_for_customer(p_token);
end;
$$;
revoke all on function public.decide_estimate_by_token(uuid, jsonb, text) from public;
grant execute on function public.decide_estimate_by_token(uuid, jsonb, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Invoice numbers: one series per outlet and financial year (April to March)
-- ---------------------------------------------------------------------------
create or replace function public.financial_year_label(d date)
returns text
language sql
immutable
set search_path = ''
as $$
  select to_char(y, 'FM00') || '-' || to_char(y + 1, 'FM00')
  from (select (extract(year from d)::int - case when extract(month from d) < 4 then 1 else 0 end) % 100 as y) s;
$$;

create or replace function public.next_invoice_no(ws uuid, d date)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  fy text := public.financial_year_label(d);
  prefix text;
  n bigint;
begin
  if not public.has_workshop_role(ws, '{owner,manager,accounts}'::public.member_role[]) then
    raise exception 'Only the owner, managers and accounts can raise invoices' using errcode = 'insufficient_privilege';
  end if;
  select invoice_prefix into prefix from public.workshops where id = ws;
  insert into public.workshop_counters (workshop_id, name, value)
  values (ws, 'invoice:' || fy, 0)
  on conflict (workshop_id, name) do nothing;
  update public.workshop_counters set value = value + 1
   where workshop_id = ws and name = 'invoice:' || fy
  returning value into n;
  return prefix || '/' || fy || '/' || lpad(n::text, 4, '0');
end;
$$;
revoke all on function public.next_invoice_no(uuid, date) from public, anon;
grant execute on function public.next_invoice_no(uuid, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Issue and cancel invoices
-- ---------------------------------------------------------------------------
create or replace function public.issue_invoice(
  p_job           uuid,
  p_bill_name     text,
  p_bill_gstin    text,
  p_bill_address  text,
  p_notes         text
)
returns table (id uuid, invoice_no text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  j record;
  inv_id uuid := gen_random_uuid();
  inv_no text;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  gstin text := nullif(upper(regexp_replace(coalesce(p_bill_gstin, ''), '\s', '', 'g')), '');
  supplier text;
  pos text;
  inter boolean;
  sums record;
  grand numeric;
begin
  select jc.*, c.name as customer_name, c.phone as customer_phone, c.address as customer_address,
         v.registration_no, v.vin,
         nullif(trim(concat_ws(' ', coalesce(mk.name, v.make_text), coalesce(md.name, v.model_text))), '') as vehicle_name
    into j
    from public.job_cards jc
    join public.vehicles v on v.id = jc.vehicle_id
    left join public.vehicle_makes mk on mk.id = v.make_id
    left join public.vehicle_models md on md.id = v.model_id
    left join public.customers c on c.id = jc.customer_id
   where jc.id = p_job
   for update of jc;
  if j.id is null then
    raise exception 'Job card not found' using errcode = 'no_data_found';
  end if;
  if not public.has_workshop_role(j.workshop_id, '{owner,manager,accounts}'::public.member_role[]) then
    raise exception 'Only the owner, managers and accounts can raise invoices' using errcode = 'insufficient_privilege';
  end if;
  if j.source <> 'carage' then
    raise exception 'Imported OKMechanic job cards already have their invoice' using errcode = 'check_violation';
  end if;
  if j.status = 'cancelled' then
    raise exception 'This job card is cancelled' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.invoices i where i.job_card_id = p_job and i.source = 'carage' and i.status = 'issued') then
    raise exception 'This job card already has an invoice' using errcode = 'unique_violation';
  end if;
  if not exists (select 1 from public.job_card_lines l where l.job_card_id = p_job) then
    raise exception 'Add work or parts to the job card before invoicing' using errcode = 'check_violation';
  end if;
  if gstin is not null and gstin !~ '^[0-9]{2}[A-Z0-9]{13}$' then
    raise exception 'The GSTIN should be 15 characters and start with the 2-digit state code' using errcode = 'check_violation';
  end if;

  supplier := public.workshop_state_code(j.workshop_id);
  pos := coalesce(left(gstin, 2), supplier);
  inter := supplier is not null and pos is not null and pos <> supplier;

  inv_no := public.next_invoice_no(j.workshop_id, today);

  -- Mark the lines before the invoice exists (an issued invoice locks them).
  update public.job_card_lines set invoice_no = inv_no, invoice_date = today where job_card_id = p_job;

  insert into public.invoices (
    id, workshop_id, job_card_id, invoice_no, invoice_date, status,
    bill_to_name, bill_to_gstin, bill_to_address, bill_to_phone,
    registration_no, vehicle_name, vin, odometer_km, supplier_state, place_of_supply, notes, created_by
  ) values (
    inv_id, j.workshop_id, p_job, inv_no, today, 'issued',
    coalesce(nullif(trim(p_bill_name), ''), j.customer_name, 'Cash customer'), gstin,
    coalesce(nullif(trim(p_bill_address), ''), j.customer_address), j.customer_phone,
    j.registration_no, j.vehicle_name, coalesce(j.vin, j.vin_at_open), j.odometer_km, supplier, pos,
    nullif(trim(p_notes), ''), (select auth.uid())
  );

  insert into public.invoice_lines (
    workshop_id, invoice_id, sort_order, line_type, part_id, labour_item_id, description, hsn_code, qty, unit,
    rate, price_includes_tax, discount_amount, taxable_value, tax_rate, cgst_amount, sgst_amount, igst_amount, total
  )
  select l.workshop_id, inv_id, row_number() over (order by l.line_type, l.sort_order, l.created_at),
         l.line_type, l.part_id, l.labour_item_id, l.description,
         coalesce(l.hsn_code, case when l.line_type = 'labour' then '998714' end),
         l.qty, l.unit, l.rate, l.price_includes_tax, l.discount_amount, l.taxable_value, coalesce(l.tax_rate, 0),
         case when inter then 0 else round(l.tax_amount / 2, 2) end,
         case when inter then 0 else l.tax_amount - round(l.tax_amount / 2, 2) end,
         case when inter then l.tax_amount else 0 end,
         l.total
    from public.job_card_lines l
   where l.job_card_id = p_job;

  select coalesce(sum(taxable_value), 0) as taxable, coalesce(sum(cgst_amount), 0) as cgst,
         coalesce(sum(sgst_amount), 0) as sgst, coalesce(sum(igst_amount), 0) as igst, coalesce(sum(total), 0) as total
    into sums
    from public.invoice_lines where invoice_id = inv_id;
  grand := round(sums.total, 0);

  update public.invoices
     set taxable_amount = sums.taxable, cgst_amount = sums.cgst, sgst_amount = sums.sgst, igst_amount = sums.igst,
         tax_amount = sums.cgst + sums.sgst + sums.igst, round_off = grand - sums.total, total_amount = grand
   where invoices.id = inv_id;

  update public.job_cards set total_amount = grand where job_cards.id = p_job;
  -- Advances taken before the invoice now count against it.
  update public.payments set invoice_id = inv_id where job_card_id = p_job and invoice_id is null;

  -- Parts leave stock.
  insert into public.part_stock_movements (workshop_id, part_id, qty_change, reason, invoice_id)
  select workshop_id, part_id, -sum(qty), 'invoice', inv_id
    from public.invoice_lines where invoice_id = inv_id and part_id is not null
   group by workshop_id, part_id;

  return query select inv_id, inv_no;
end;
$$;
revoke all on function public.issue_invoice(uuid, text, text, text, text) from public, anon;
grant execute on function public.issue_invoice(uuid, text, text, text, text) to authenticated;

create or replace function public.cancel_invoice(p_invoice uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv record;
begin
  select * into inv from public.invoices where id = p_invoice for update;
  if inv.id is null then
    raise exception 'Invoice not found' using errcode = 'no_data_found';
  end if;
  if not public.has_workshop_role(inv.workshop_id, '{owner,manager}'::public.member_role[]) then
    raise exception 'Only the owner or a manager can cancel an invoice' using errcode = 'insufficient_privilege';
  end if;
  if inv.source <> 'carage' or inv.status <> 'issued' then
    raise exception 'Only a live Carage invoice can be cancelled' using errcode = 'check_violation';
  end if;
  if nullif(trim(p_reason), '') is null then
    raise exception 'Give a reason for cancelling' using errcode = 'check_violation';
  end if;

  update public.invoices
     set status = 'cancelled', cancelled_at = now(), cancelled_by = (select auth.uid()), cancel_reason = trim(p_reason)
   where id = inv.id;
  update public.job_card_lines set invoice_no = null, invoice_date = null where job_card_id = inv.job_card_id;
  update public.job_cards set total_amount = 0 where id = inv.job_card_id;
  -- Payments stay on the job card and move to the next invoice.
  update public.payments set invoice_id = null where invoice_id = inv.id;

  insert into public.part_stock_movements (workshop_id, part_id, qty_change, reason, invoice_id)
  select workshop_id, part_id, sum(qty), 'invoice_cancelled', inv.id
    from public.invoice_lines where invoice_id = inv.id and part_id is not null
   group by workshop_id, part_id;
end;
$$;
revoke all on function public.cancel_invoice(uuid, text) from public, anon;
grant execute on function public.cancel_invoice(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Row-level security and grants for the new tables
-- ---------------------------------------------------------------------------
alter table public.invoice_lines enable row level security;
create policy "role read" on public.invoice_lines for select to authenticated
  using (public.has_workshop_role(workshop_id, '{owner,manager,advisor,accounts,viewer}'::public.member_role[]));
grant select on public.invoice_lines to authenticated;
grant select, insert, update, delete on public.invoice_lines to service_role;

alter table public.part_stock_movements enable row level security;
create policy "role read" on public.part_stock_movements for select to authenticated
  using (public.has_workshop_role(workshop_id, '{owner,manager,advisor,accounts,viewer}'::public.member_role[]));
create policy "role insert" on public.part_stock_movements for insert to authenticated
  with check (
    public.has_workshop_role(workshop_id, '{owner,manager,accounts}'::public.member_role[])
    and reason in ('purchase', 'adjustment') and invoice_id is null
  );
grant select, insert on public.part_stock_movements to authenticated;
grant select, insert, update, delete on public.part_stock_movements to service_role;
grant usage, select on sequence public.part_stock_movements_id_seq to authenticated, service_role;

-- Invoices are written only by issue_invoice() and cancel_invoice().
drop policy if exists "role insert" on public.invoices;
drop policy if exists "role update" on public.invoices;

revoke all on function public.workshop_state_code(uuid) from public, anon;
grant execute on function public.workshop_state_code(uuid) to authenticated, service_role;
