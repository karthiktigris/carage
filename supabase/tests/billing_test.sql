-- Billing: line amounts, estimates and approval, GST invoices, payments, stock.
-- Run after the migrations on a scratch database (see scripts/db/test.sh).
\set ON_ERROR_STOP on
begin;

-- a = advisor, c = accounts, m = manager, v = viewer at outlet 1 (Tamil Nadu GSTIN).
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'a@billing.test'),
  ('00000000-0000-0000-0000-0000000000c2', 'c@billing.test'),
  ('00000000-0000-0000-0000-0000000000c3', 'm@billing.test'),
  ('00000000-0000-0000-0000-0000000000c4', 'v@billing.test');
insert into public.workshops (id, slug, name, gstin) values
  ('12000000-0000-0000-0000-000000000001', 'bill-outlet-1', 'Outlet 1', '33ABCDE1234F1Z5');
insert into public.workshop_members (workshop_id, user_id, role) values
  ('12000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'advisor'),
  ('12000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c2', 'accounts'),
  ('12000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c3', 'manager'),
  ('12000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c4', 'viewer');
insert into public.customers (id, workshop_id, name, phone) values
  ('22000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', 'Ravi', '9876522222');
insert into public.vehicles (id, workshop_id, customer_id, registration_no, vin) values
  ('32000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', '22000000-0000-0000-0000-000000000001', 'TN38CC0001', 'MA3EWDE1S00654321');
insert into public.job_cards (id, workshop_id, customer_id, vehicle_id, job_no) values
  ('42000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', '22000000-0000-0000-0000-000000000001', '32000000-0000-0000-0000-000000000001', 'RO1');
insert into public.parts (id, workshop_id, name, tax_rate, sale_price, stock_qty) values
  ('52000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', 'Oil filter', 18, 590, 5);
insert into public.labour_items (id, workshop_id, name, tax_rate, rate) values
  ('62000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', 'Periodic service', 18, 2500);

-- Line amounts: GST-inclusive part, GST-exclusive labour.
do $$
declare a record;
begin
  select * into a from public.gst_line_amounts(1, 590, 0, 18, true);
  if a.taxable <> 500.00 or a.tax <> 90.00 or a.total <> 590.00 then raise exception 'inclusive amounts wrong: %', a; end if;
  select * into a from public.gst_line_amounts(1, 2500, 100, 18, false);
  if a.taxable <> 2400.00 or a.tax <> 432.00 or a.total <> 2832.00 then raise exception 'exclusive amounts wrong: %', a; end if;
  select * into a from public.gst_line_amounts(1.5, 333.33, 0, 28, true);
  if a.total <> 500.00 or a.taxable <> 390.63 or a.tax <> 109.37 then raise exception 'rounding wrong: %', a; end if;
  if public.financial_year_label('2026-12-20') <> '26-27' or public.financial_year_label('2027-03-31') <> '26-27'
     or public.financial_year_label('2027-04-01') <> '27-28' then
    raise exception 'financial year label wrong';
  end if;
end;
$$;

set local role authenticated;

-- Advisor builds and sends an estimate.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
insert into public.estimates (id, workshop_id, job_card_id, version, share_token) values
  ('72000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', '42000000-0000-0000-0000-000000000001', 1,
   '82000000-0000-0000-0000-000000000001');
insert into public.estimate_lines (id, workshop_id, estimate_id, sort_order, line_type, part_id, description, qty, rate, tax_rate, price_includes_tax) values
  ('92000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', 1, 'part',
   '52000000-0000-0000-0000-000000000001', 'Oil filter', 2, 590, 18, true);
insert into public.estimate_lines (id, workshop_id, estimate_id, sort_order, line_type, labour_item_id, description, qty, rate, tax_rate) values
  ('92000000-0000-0000-0000-000000000002', '12000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', 2, 'labour',
   '62000000-0000-0000-0000-000000000001', 'Periodic service', 1, 2500, 18),
  ('92000000-0000-0000-0000-000000000003', '12000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', 3, 'labour',
   null, 'Underbody coating', 1, 3000, 18);
update public.estimates set status = 'sent', sent_at = now() where id = '72000000-0000-0000-0000-000000000001';
update public.job_cards set status = 'estimate_sent' where id = '42000000-0000-0000-0000-000000000001';

do $$
declare n numeric;
begin
  select total into n from public.estimate_lines where id = '92000000-0000-0000-0000-000000000001';
  if n <> 1180 then raise exception 'estimate line total should be worked out, got %', n; end if;
  begin
    update public.estimate_lines set rate = 1 where id = '92000000-0000-0000-0000-000000000001';
    raise exception 'sent estimate lines must be locked';
  exception when check_violation then null;
  end;
end;
$$;

-- The customer opens the link without signing in and decides.
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$
declare
  j jsonb;
begin
  j := public.estimate_for_customer('82000000-0000-0000-0000-000000000001');
  if j is null or jsonb_array_length(j -> 'lines') <> 3 then raise exception 'customer should see 3 lines: %', j; end if;
  if public.estimate_for_customer('82000000-0000-0000-0000-0000000000ff') is not null then raise exception 'wrong token must show nothing'; end if;
  j := public.decide_estimate_by_token('82000000-0000-0000-0000-000000000001',
    '[{"line": "92000000-0000-0000-0000-000000000001", "decision": "approved"},
      {"line": "92000000-0000-0000-0000-000000000002", "decision": "approved"},
      {"line": "92000000-0000-0000-0000-000000000003", "decision": "rejected"}]'::jsonb, 'Ravi');
  if j ->> 'status' <> 'partially_approved' then raise exception 'estimate should be partially approved: %', j ->> 'status'; end if;
  begin
    perform public.decide_estimate_by_token('82000000-0000-0000-0000-000000000001', '[]'::jsonb, 'Ravi');
    raise exception 'a decided estimate should not take more decisions';
  exception when check_violation then null;
  end;
end;
$$;
reset role;
set local role authenticated;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
do $$
declare n int; s text;
begin
  select count(*) into n from public.job_card_lines where job_card_id = '42000000-0000-0000-0000-000000000001';
  if n <> 2 then raise exception 'approved lines should be on the job card, got %', n; end if;
  select status into s from public.job_cards where id = '42000000-0000-0000-0000-000000000001';
  if s <> 'in_progress' then raise exception 'job should go back to in progress, got %', s; end if;
  select count(*) into n from public.approvals where decision = 'rejected' and reason = 'Declined by the customer';
  if n <> 1 then raise exception 'refusal should be logged with a reason'; end if;
  -- A small extra added straight to the job card (labour priced before GST).
  insert into public.job_card_lines (workshop_id, job_card_id, line_type, description, qty, rate, tax_rate)
  values ('12000000-0000-0000-0000-000000000001', '42000000-0000-0000-0000-000000000001', 'labour', 'Wiper fitting', 1, 100.50, 18);
  -- Advance before the invoice.
  insert into public.payments (workshop_id, job_card_id, amount, method) values
    ('12000000-0000-0000-0000-000000000001', '42000000-0000-0000-0000-000000000001', 1000, 'upi');
  begin
    perform public.issue_invoice('42000000-0000-0000-0000-000000000001', null, null, null, null);
    raise exception 'advisors should not raise invoices';
  exception when insufficient_privilege then null;
  end;
end;
$$;

-- Accounts raises the invoice.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', true);
do $$
declare
  r record;
  inv record;
  n numeric;
begin
  select * into r from public.issue_invoice('42000000-0000-0000-0000-000000000001', null, null, null, null);
  if r.invoice_no <> 'INV/' || public.financial_year_label((now() at time zone 'Asia/Kolkata')::date) || '/0001' then
    raise exception 'unexpected invoice number %', r.invoice_no;
  end if;
  select * into inv from public.invoices where id = r.id;
  -- 1180 (parts, incl.) + 2950 (labour) + 118.59 (wiper) = 4248.59 -> 4249
  if inv.total_amount <> 4249 or inv.round_off <> 0.41 then raise exception 'invoice total wrong: % %', inv.total_amount, inv.round_off; end if;
  if inv.igst_amount <> 0 or inv.cgst_amount + inv.sgst_amount <> inv.tax_amount or inv.tax_amount <> 648.09 then
    raise exception 'intra-state invoice should split CGST/SGST: % % % %', inv.cgst_amount, inv.sgst_amount, inv.igst_amount, inv.tax_amount;
  end if;
  if inv.taxable_amount + inv.tax_amount + inv.round_off <> inv.total_amount then raise exception 'invoice does not add up'; end if;
  if inv.bill_to_name <> 'Ravi' or inv.registration_no <> 'TN38CC0001' then raise exception 'bill-to snapshot missing'; end if;
  select count(*) into n from public.invoice_lines where invoice_id = r.id and hsn_code = '998714';
  if n <> 2 then raise exception 'labour lines should default to SAC 998714, got %', n; end if;
  select due_amount into n from public.job_cards where id = '42000000-0000-0000-0000-000000000001';
  if n <> 3249 then raise exception 'due should be 3249 after the advance, got %', n; end if;
  select count(*) into n from public.payments where invoice_id = r.id;
  if n <> 1 then raise exception 'the advance should attach to the invoice'; end if;
  begin
    update public.job_card_lines set rate = 1 where job_card_id = '42000000-0000-0000-0000-000000000001';
    raise exception 'invoiced lines must be locked';
  exception when check_violation then null;
  end;
  begin
    perform public.issue_invoice('42000000-0000-0000-0000-000000000001', null, null, null, null);
    raise exception 'second invoice must be refused';
  exception when unique_violation then null;
  end;
  begin
    perform public.cancel_invoice(r.id, 'Wrong customer');
    raise exception 'accounts should not cancel invoices';
  exception when insufficient_privilege then null;
  end;
  insert into public.payments (workshop_id, job_card_id, amount, method) values
    ('12000000-0000-0000-0000-000000000001', '42000000-0000-0000-0000-000000000001', 3249, 'cash');
  select due_amount into n from public.job_cards where id = '42000000-0000-0000-0000-000000000001';
  if n <> 0 then raise exception 'fully paid job should owe nothing, got %', n; end if;
  begin
    insert into public.invoices (workshop_id, job_card_id, invoice_no, invoice_date) values
      ('12000000-0000-0000-0000-000000000001', '42000000-0000-0000-0000-000000000001', 'X', current_date);
    raise exception 'direct invoice inserts must be refused';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
do $$
declare n numeric;
begin
  select stock_qty into n from public.parts where id = '52000000-0000-0000-0000-000000000001';
  if n <> 3 then raise exception 'two filters should leave stock, got %', n; end if;
end;
$$;
set local role authenticated;

-- Manager cancels; stock returns; the new invoice goes to an interstate GSTIN.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c3', true);
do $$
declare
  old_id uuid;
  r record;
  inv record;
  n numeric;
begin
  select id into old_id from public.invoices where job_card_id = '42000000-0000-0000-0000-000000000001' and status = 'issued';
  perform public.cancel_invoice(old_id, 'Customer wants the company GSTIN on the bill');
  select total_amount into n from public.job_cards where id = '42000000-0000-0000-0000-000000000001';
  if n <> 0 then raise exception 'cancelled invoice should clear the job total'; end if;
  select stock_qty into n from public.parts where id = '52000000-0000-0000-0000-000000000001';
  if n <> 5 then raise exception 'cancelling should return stock, got %', n; end if;
  update public.job_card_lines set discount_amount = 0.50 where job_card_id = '42000000-0000-0000-0000-000000000001' and description = 'Wiper fitting';

  select * into r from public.issue_invoice('42000000-0000-0000-0000-000000000001', 'Acme Logistics', '29ABCDE1234F1Z5', 'Bengaluru', null);
  if r.invoice_no not like '%/0002' then raise exception 'numbering should continue, got %', r.invoice_no; end if;
  select * into inv from public.invoices where id = r.id;
  if inv.cgst_amount <> 0 or inv.igst_amount <> inv.tax_amount or inv.place_of_supply <> '29' then
    raise exception 'interstate invoice should be IGST';
  end if;
  select count(*) into n from public.payments where invoice_id = r.id;
  if n <> 2 then raise exception 'payments should follow to the new invoice, got %', n; end if;
end;
$$;

-- Viewer reads invoices and lines, records nothing.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c4', true);
do $$
declare n int;
begin
  select count(*) into n from public.invoice_lines;
  if n <> 6 then raise exception 'viewer should read both invoices'' lines, got %', n; end if;
  begin
    insert into public.part_stock_movements (workshop_id, part_id, qty_change, reason) values
      ('12000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000001', 10, 'purchase');
    raise exception 'viewer should not move stock';
  exception when insufficient_privilege then null;
  end;
end;
$$;

-- Accounts receives stock.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', true);
insert into public.part_stock_movements (workshop_id, part_id, qty_change, reason, note) values
  ('12000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000001', 10, 'purchase', 'Bill 123');

reset role;
do $$
declare n numeric;
begin
  select stock_qty into n from public.parts where id = '52000000-0000-0000-0000-000000000001';
  if n <> 13 then raise exception 'stock should be 13, got %', n; end if;
end;
$$;

rollback;
\echo billing_test.sql: all checks passed
