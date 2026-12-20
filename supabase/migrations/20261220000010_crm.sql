-- CRM for the front desk: when each car is next due, which customers have
-- stopped coming, a follow-up queue for the day, and a log of every call or
-- message to a customer.
--
-- Messages go out from staff phones (WhatsApp click-to-chat, calls, email);
-- nothing here sends anything by itself. A customer who has said no to
-- reminders (latest 'reminders' row in customer_consents is granted = false)
-- never gets a reminder task.

-- ---------------------------------------------------------------------------
-- Settings per outlet
-- ---------------------------------------------------------------------------
alter table public.workshops
  add column crm_service_interval_months smallint not null default 6
    check (crm_service_interval_months between 1 and 36),
  add column crm_service_interval_km     integer  not null default 10000
    check (crm_service_interval_km between 1000 and 100000),
  add column crm_followup_after_days     smallint not null default 3
    check (crm_followup_after_days between 1 and 30);

-- Why a car has dropped out of the lists (sold, scrapped, moved away).
alter table public.vehicles
  add column crm_inactive_reason text
    check (crm_inactive_reason is null or crm_inactive_reason in ('sold', 'scrapped', 'moved', 'other'));

-- ---------------------------------------------------------------------------
-- Follow-up tasks and the contact log
-- ---------------------------------------------------------------------------
create type public.crm_task_kind as enum (
  'service_due', 'post_service', 'lapsed', 'insurance_renewal', 'puc_renewal', 'manual'
);
create type public.crm_task_status as enum ('open', 'done', 'cancelled');
create type public.crm_channel as enum ('call', 'whatsapp', 'email', 'visit', 'note');
create type public.crm_outcome as enum (
  'reached', 'booked', 'no_answer', 'not_interested', 'opted_out', 'wrong_number', 'sold'
);

create table public.crm_tasks (
  id            uuid primary key default gen_random_uuid(),
  workshop_id   uuid not null references public.workshops (id) on delete cascade,
  customer_id   uuid not null,
  vehicle_id    uuid,
  job_card_id   uuid,
  kind          public.crm_task_kind not null,
  -- One task per reminder cycle: e.g. the job card a service reminder
  -- follows, or the expiry date a renewal reminder is for. Done or
  -- cancelled tasks keep their key so the same reminder isn't made twice.
  cycle_key     text not null,
  due_on        date not null,
  reason        text,
  status        public.crm_task_status not null default 'open',
  outcome       public.crm_outcome,
  attempts      smallint not null default 0,
  rating        smallint check (rating between 1 and 5),
  note          text,
  completed_at  timestamptz,
  completed_by  uuid references auth.users (id) on delete set null,
  created_by    uuid references auth.users (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, workshop_id),
  unique (workshop_id, kind, customer_id, cycle_key),
  check ((status = 'open') = (completed_at is null)),
  foreign key (customer_id, workshop_id) references public.customers (id, workshop_id) on delete cascade,
  foreign key (vehicle_id, workshop_id) references public.vehicles (id, workshop_id) on delete cascade,
  foreign key (job_card_id, workshop_id) references public.job_cards (id, workshop_id) on delete cascade
);
create index crm_tasks_queue_idx on public.crm_tasks (workshop_id, due_on) where status = 'open';
create index crm_tasks_customer_idx on public.crm_tasks (customer_id, created_at desc);
create trigger crm_tasks_updated_at before update on public.crm_tasks
  for each row execute function public.set_updated_at();

-- Append-only log of every contact with a customer.
create table public.customer_interactions (
  id           uuid primary key default gen_random_uuid(),
  workshop_id  uuid not null references public.workshops (id) on delete cascade,
  customer_id  uuid not null,
  vehicle_id   uuid,
  task_id      uuid,
  channel      public.crm_channel not null,
  outcome      public.crm_outcome,
  rating       smallint check (rating between 1 and 5),
  note         text,
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  foreign key (customer_id, workshop_id) references public.customers (id, workshop_id) on delete cascade,
  foreign key (vehicle_id, workshop_id) references public.vehicles (id, workshop_id) on delete set null (vehicle_id),
  foreign key (task_id, workshop_id) references public.crm_tasks (id, workshop_id) on delete set null (task_id)
);
create index customer_interactions_customer_idx on public.customer_interactions (customer_id, created_at desc);

alter table public.crm_tasks enable row level security;
alter table public.customer_interactions enable row level security;

create policy "role read" on public.crm_tasks for select to authenticated
  using (public.has_workshop_role(workshop_id, '{owner,manager,advisor,accounts,viewer}'::public.member_role[]));
create policy "role insert" on public.crm_tasks for insert to authenticated
  with check (public.has_workshop_role(workshop_id, '{owner,manager,advisor}'::public.member_role[]));
create policy "role update" on public.crm_tasks for update to authenticated
  using (public.has_workshop_role(workshop_id, '{owner,manager,advisor}'::public.member_role[]))
  with check (public.has_workshop_role(workshop_id, '{owner,manager,advisor}'::public.member_role[]));
create policy "role delete" on public.crm_tasks for delete to authenticated
  using (public.has_workshop_role(workshop_id, '{owner,manager}'::public.member_role[]));

create policy "role read" on public.customer_interactions for select to authenticated
  using (public.has_workshop_role(workshop_id, '{owner,manager,advisor,accounts,viewer}'::public.member_role[]));
create policy "role insert" on public.customer_interactions for insert to authenticated
  with check (public.has_workshop_role(workshop_id, '{owner,manager,advisor}'::public.member_role[]));
create policy "role delete" on public.customer_interactions for delete to authenticated
  using (public.has_workshop_role(workshop_id, '{owner,manager}'::public.member_role[]));

grant select, insert, update, delete on public.crm_tasks to authenticated, service_role;
grant select, insert, delete on public.customer_interactions to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Where each car stands: last visit, last service, when the next one is due
-- ---------------------------------------------------------------------------
-- A visit counts as a service when a line on it looks like periodic
-- maintenance (OKMechanic's "PMS", "General checkup", "Engine oil service").
create or replace function public.is_service_line(description text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select description ~* '(\mpms\M|periodic|general\s*che|oil\s*service|engine\s*oil|oil\s*change|free\s*service|paid\s*service)';
$$;

-- security_invoker: row-level security on vehicles, customers and job cards
-- decides what each user sees, exactly as if they had queried those tables.
create or replace view public.crm_vehicle_status
with (security_invoker = true)
as
with visit_totals as (
  select jc.vehicle_id,
         count(*)                                   as visits,
         sum(jc.total_amount)                       as total_spent,
         sum(greatest(jc.due_amount, 0))            as amount_due,
         min(jc.opened_at)                          as first_visit_at,
         max(jc.opened_at)                          as last_visit_at,
         max(jc.policy_expiry_on)                   as policy_expiry_on,
         max(jc.odometer_km) - min(jc.odometer_km)  as km_driven,
         extract(epoch from (max(jc.opened_at) filter (where jc.odometer_km is not null)
                           - min(jc.opened_at) filter (where jc.odometer_km is not null))) / 86400 as days_between_readings
    from public.job_cards jc
   where jc.status <> 'cancelled'
   group by jc.vehicle_id
),
visits as (
  -- km per day from the first and last odometer readings, when they are at
  -- least a month apart and the rate is believable (typing slips in the
  -- imported readings would otherwise make cars look due every week)
  select t.*,
         case
           when t.days_between_readings >= 30
            and t.km_driven / t.days_between_readings between 1 and 200
           then t.km_driven / t.days_between_readings
         end as km_per_day
    from visit_totals t
)
select v.id                       as vehicle_id,
       v.workshop_id,
       v.customer_id,
       c.name                     as customer_name,
       c.phone,
       c.email,
       c.whatsapp_opt_in,
       (select cc.granted
          from public.customer_consents cc
         where cc.customer_id = c.id and cc.purpose = 'reminders'
         order by cc.recorded_at desc
         limit 1)                 as reminders_consent,
       v.registration_no,
       coalesce(mk.name, v.make_text)  as make_name,
       coalesce(md.name, v.model_text) as model_name,
       v.crm_inactive_reason,
       coalesce(vi.visits, 0)     as visits,
       coalesce(vi.total_spent, 0) as total_spent,
       coalesce(vi.amount_due, 0) as amount_due,
       vi.first_visit_at,
       vi.last_visit_at,
       (vi.last_visit_at at time zone 'Asia/Kolkata')::date as last_visit_on,
       ls.id                      as last_service_job_id,
       (ls.opened_at at time zone 'Asia/Kolkata')::date as last_service_on,
       ls.odometer_km             as last_service_km,
       v.odometer_km,
       v.odometer_recorded_on,
       round(vi.km_per_day::numeric, 1) as km_per_day,
       due.due_on                 as service_due_on,
       due.basis                  as service_due_basis,
       coalesce(v.insurance_expiry_on, vi.policy_expiry_on) as insurance_expiry_on,
       v.puc_expiry_on
  from public.vehicles v
  join public.workshops w on w.id = v.workshop_id
  left join public.customers c on c.id = v.customer_id and c.workshop_id = v.workshop_id
  left join public.vehicle_makes mk on mk.id = v.make_id
  left join public.vehicle_models md on md.id = v.model_id
  left join visits vi on vi.vehicle_id = v.id
  left join lateral (
    select jc.id, jc.opened_at, jc.odometer_km
      from public.job_cards jc
     where jc.vehicle_id = v.id
       and jc.status <> 'cancelled'
       and exists (select 1 from public.job_card_lines l
                    where l.job_card_id = jc.id and public.is_service_line(l.description))
     order by jc.opened_at desc
     limit 1
  ) ls on true
  left join lateral (
    -- The base date is the last service, else the last visit. A due date
    -- typed on the vehicle wins when it is after the base and no more than
    -- 18 months out (imported records have typos like the year 2479).
    select base.on_date as base_on,
           case
             when v.next_service_due_on > coalesce(base.on_date, '-infinity')
              and v.next_service_due_on <= coalesce(base.on_date, v.next_service_due_on) + interval '18 months'
             then v.next_service_due_on
           end as entered_on,
           (base.on_date + make_interval(months => w.crm_service_interval_months))::date as by_months,
           case when vi.km_per_day > 0 then base.on_date + ceil(w.crm_service_interval_km / vi.km_per_day)::int end as by_km
      from (select (coalesce(ls.opened_at, vi.last_visit_at) at time zone 'Asia/Kolkata')::date as on_date) base
  ) d on true
  left join lateral (
    select coalesce(d.entered_on, least(d.by_months, d.by_km)) as due_on,
           case
             when d.entered_on is not null then 'entered'
             when d.by_km < d.by_months then 'km'
             when ls.id is not null then 'months'
             when vi.last_visit_at is not null then 'months_since_visit'
           end as basis
  ) due on true;

grant select on public.crm_vehicle_status to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Fill the follow-up queue. Safe to run any number of times: a reminder that
-- already has a task (open, done or cancelled) is never added again.
-- ---------------------------------------------------------------------------
create or replace function public.crm_refresh_queue(p_workshop_id uuid, p_today date default null)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  today date := coalesce(p_today, (now() at time zone 'Asia/Kolkata')::date);
  followup_days int;
  added int := 0;
  n int;
begin
  if not public.has_workshop_role(p_workshop_id, '{owner,manager,advisor}'::public.member_role[]) then
    raise exception 'Only the front desk can update the follow-up queue' using errcode = 'insufficient_privilege';
  end if;
  select crm_followup_after_days into followup_days from public.workshops where id = p_workshop_id;

  -- Service due within a week, or overdue by up to a month. Cars overdue for
  -- longer stay on the service-due and lapsed lists instead of flooding the
  -- queue; the front desk adds the ones worth a call.
  insert into public.crm_tasks (workshop_id, customer_id, vehicle_id, kind, cycle_key, due_on, reason)
  select s.workshop_id, s.customer_id, s.vehicle_id, 'service_due',
         coalesce('after:' || s.last_service_job_id::text, 'due:' || s.service_due_on::text),
         greatest(s.service_due_on - 7, today),
         'Service due ' || to_char(s.service_due_on, 'FMDD Mon YYYY')
    from public.crm_vehicle_status s
   where s.workshop_id = p_workshop_id
     and s.customer_id is not null
     and s.crm_inactive_reason is null
     and s.reminders_consent is distinct from false
     and s.service_due_on between today - 30 and today + 7
  on conflict (workshop_id, kind, customer_id, cycle_key) do nothing;
  get diagnostics n = row_count; added := added + n;

  -- A check-in call a few days after delivery, for jobs opened in Carage.
  insert into public.crm_tasks (workshop_id, customer_id, vehicle_id, job_card_id, kind, cycle_key, due_on, reason)
  select jc.workshop_id, jc.customer_id, jc.vehicle_id, jc.id, 'post_service', jc.id::text,
         (jc.delivered_at at time zone 'Asia/Kolkata')::date + followup_days,
         'Delivered ' || to_char(jc.delivered_at at time zone 'Asia/Kolkata', 'FMDD Mon') || coalesce(' · ' || jc.job_no, '')
    from public.job_cards jc
   where jc.workshop_id = p_workshop_id
     and jc.source = 'carage'
     and jc.delivered_at is not null
     and jc.status in ('delivered', 'invoiced', 'closed')
     and (jc.delivered_at at time zone 'Asia/Kolkata')::date + followup_days between today - 14 and today
  on conflict (workshop_id, kind, customer_id, cycle_key) do nothing;
  get diagnostics n = row_count; added := added + n;

  -- Insurance expiring within 30 days, PUC within 15.
  insert into public.crm_tasks (workshop_id, customer_id, vehicle_id, kind, cycle_key, due_on, reason)
  select s.workshop_id, s.customer_id, s.vehicle_id, 'insurance_renewal', s.insurance_expiry_on::text,
         greatest(s.insurance_expiry_on - 30, today),
         'Insurance expires ' || to_char(s.insurance_expiry_on, 'FMDD Mon YYYY')
    from public.crm_vehicle_status s
   where s.workshop_id = p_workshop_id
     and s.customer_id is not null
     and s.crm_inactive_reason is null
     and s.reminders_consent is distinct from false
     and s.insurance_expiry_on between today and today + 30
  on conflict (workshop_id, kind, customer_id, cycle_key) do nothing;
  get diagnostics n = row_count; added := added + n;

  insert into public.crm_tasks (workshop_id, customer_id, vehicle_id, kind, cycle_key, due_on, reason)
  select s.workshop_id, s.customer_id, s.vehicle_id, 'puc_renewal', s.puc_expiry_on::text,
         greatest(s.puc_expiry_on - 15, today),
         'PUC expires ' || to_char(s.puc_expiry_on, 'FMDD Mon YYYY')
    from public.crm_vehicle_status s
   where s.workshop_id = p_workshop_id
     and s.customer_id is not null
     and s.crm_inactive_reason is null
     and s.reminders_consent is distinct from false
     and s.puc_expiry_on between today and today + 15
  on conflict (workshop_id, kind, customer_id, cycle_key) do nothing;
  get diagnostics n = row_count; added := added + n;

  return added;
end;
$$;

-- ---------------------------------------------------------------------------
-- Record a call or message, and move the task on
-- ---------------------------------------------------------------------------
--   reached, booked, not_interested, wrong_number  -> task done
--   opted_out  -> task done, and the customer's "no reminders" is logged
--   sold       -> task done, and the car leaves the reminder lists
--   no_answer or no outcome -> task stays open, due again on p_next_on
--                              (tomorrow if not given)
create or replace function public.crm_log_contact(
  p_task_id  uuid,
  p_channel  public.crm_channel,
  p_outcome  public.crm_outcome,
  p_note     text,
  p_rating   smallint,
  p_next_on  date
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  t record;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  closes boolean := p_outcome is not null and p_outcome <> 'no_answer';
begin
  select * into t from public.crm_tasks where id = p_task_id for update;
  if t.id is null then
    raise exception 'Follow-up not found' using errcode = 'no_data_found';
  end if;
  if t.status <> 'open' then
    raise exception 'This follow-up is already closed' using errcode = 'check_violation';
  end if;
  if p_next_on is not null and p_next_on < today then
    raise exception 'Pick a date from today onwards' using errcode = 'check_violation';
  end if;

  insert into public.customer_interactions (workshop_id, customer_id, vehicle_id, task_id, channel, outcome, rating, note)
  values (t.workshop_id, t.customer_id, t.vehicle_id, t.id, p_channel, p_outcome, p_rating, nullif(trim(p_note), ''));

  update public.crm_tasks
     set attempts     = attempts + case when p_channel in ('call', 'whatsapp', 'email') then 1 else 0 end,
         outcome      = coalesce(p_outcome, outcome),
         rating       = coalesce(p_rating, rating),
         note         = coalesce(nullif(trim(p_note), ''), note),
         status       = case when closes then 'done'::public.crm_task_status else status end,
         completed_at = case when closes then now() end,
         completed_by = case when closes then (select auth.uid()) end,
         due_on       = case when closes then due_on else coalesce(p_next_on, today + 1) end
   where id = t.id;

  if p_outcome = 'opted_out' then
    insert into public.customer_consents (workshop_id, customer_id, purpose, granted, channel, recorded_by)
    values (t.workshop_id, t.customer_id, 'reminders', false,
            case when p_channel = 'whatsapp' then 'whatsapp_link' else 'phone' end, (select auth.uid()));
    -- Nothing else to remind them about.
    update public.crm_tasks
       set status = 'cancelled', completed_at = now(), completed_by = (select auth.uid())
     where workshop_id = t.workshop_id and customer_id = t.customer_id and status = 'open'
       and kind <> 'post_service' and id <> t.id;
  elsif p_outcome = 'sold' and t.vehicle_id is not null then
    update public.vehicles set crm_inactive_reason = 'sold' where id = t.vehicle_id;
    update public.crm_tasks
       set status = 'cancelled', completed_at = now(), completed_by = (select auth.uid())
     where vehicle_id = t.vehicle_id and status = 'open' and id <> t.id;
  end if;
end;
$$;

revoke all on function public.crm_refresh_queue(uuid, date) from public, anon;
revoke all on function public.crm_log_contact(uuid, public.crm_channel, public.crm_outcome, text, smallint, date) from public, anon;
grant execute on function public.crm_refresh_queue(uuid, date) to authenticated, service_role;
grant execute on function public.crm_log_contact(uuid, public.crm_channel, public.crm_outcome, text, smallint, date) to authenticated, service_role;
grant execute on function public.is_service_line(text) to authenticated, service_role;
