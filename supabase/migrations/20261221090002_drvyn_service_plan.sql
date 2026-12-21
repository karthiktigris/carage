-- DRVYN step 2: service schedules, "cars like yours" figures, and the
-- owner's reminder consent.
--
-- A schedule row applies to every car (make and model blank), to one make,
-- or to one model, optionally for one fuel. The most specific row for an
-- item wins. The seed below is a typical schedule by fuel; add model rows
-- from the maker's service booklet as they're checked.

create table public.service_schedule_items (
  id               uuid primary key default gen_random_uuid(),
  item_key         text not null check (item_key ~ '^[a-z_]+$'),
  title            text not null,
  make_id          uuid references public.vehicle_makes (id) on delete cascade,
  model_id         uuid references public.vehicle_models (id) on delete cascade,
  fuel_type        public.fuel_type,
  interval_km      integer check (interval_km > 0),
  interval_months  integer check (interval_months > 0),
  -- POSIX regex (case-insensitive) that finds this job in workshop line descriptions
  match_pattern    text not null,
  why              text not null,
  source           text not null default 'typical' check (source in ('typical', 'maker')),
  sort             integer not null default 100,
  check (interval_km is not null or interval_months is not null),
  check (model_id is null or make_id is not null)
);
alter table public.service_schedule_items
  add constraint service_schedule_items_key unique nulls not distinct (item_key, make_id, model_id, fuel_type);

alter table public.service_schedule_items enable row level security;
create policy "signed-in users read schedules" on public.service_schedule_items for select to authenticated using (true);

insert into public.service_schedule_items (item_key, title, fuel_type, interval_km, interval_months, match_pattern, why, sort) values
  ('engine_oil', 'Engine oil and filter', null, 10000, 12, 'engine oil|oil filter|oil change|\mpms\M|periodic', 'Old oil stops protecting the engine. Most cars in India need fresh oil every 10,000 km or once a year, whichever comes first.', 10),
  ('air_filter', 'Air filter', null, 20000, 24, 'air filter|air cleaner', 'A clogged air filter costs mileage and power, faster on dusty roads.', 20),
  ('cabin_filter', 'Cabin AC filter', null, 15000, 12, 'ac filter|cabin filter|pollen|a/c filter', 'Keeps dust and smells out of the cabin and helps the AC cool.', 30),
  ('spark_plugs', 'Spark plugs', 'petrol', 40000, null, 'spark plug', 'Worn plugs cause misfires, poor mileage and hard starts.', 40),
  ('spark_plugs', 'Spark plugs', 'cng', 30000, null, 'spark plug', 'CNG burns hotter, so plugs wear sooner than on petrol.', 40),
  ('fuel_filter', 'Fuel filter', 'diesel', 20000, 24, 'fuel filter|diesel filter', 'Diesel engines are sensitive to dirt and water in the fuel.', 45),
  ('brake_fluid', 'Brake fluid', null, 40000, 24, 'brake fluid|brake oil', 'Brake fluid takes in moisture over time, which makes braking softer.', 50),
  ('coolant', 'Coolant', null, 40000, 48, 'coolant|radiator flush', 'Old coolant stops protecting the engine from overheating and rust.', 60),
  ('wheel_alignment', 'Wheel alignment and balancing', null, 10000, 12, 'alignment|balancing', 'Keeps the car straight and stops tyres wearing unevenly.', 70),
  ('battery', 'Battery', null, null, 48, 'batter', 'Car batteries in Indian heat usually last 3 to 5 years. A load test tells you before it fails.', 80),
  ('tyres', 'Tyres', null, 40000, 60, '\mtyres?\M|\mtires?\M', 'Check tread depth and sidewalls. Most tyres need replacing by 40,000 km or 5 years.', 90),
  ('clutch', 'Clutch', null, 60000, null, 'clutch', 'Clutch life depends on driving. City cars often need one between 50,000 and 80,000 km.', 100);

-- Electric cars: no oil, plugs, fuel filter or clutch.
insert into public.service_schedule_items (item_key, title, fuel_type, interval_km, interval_months, match_pattern, why, sort) values
  ('engine_oil', 'Periodic check-up', 'electric', 15000, 12, '\mpms\M|periodic|general check', 'A yearly check of brakes, suspension, cooling and the high-voltage system.', 10),
  ('spark_plugs', 'Not needed on electric cars', 'electric', 999999, null, '^$', 'Electric cars have no spark plugs.', 999),
  ('clutch', 'Not needed on electric cars', 'electric', 999999, null, '^$', 'Electric cars have no clutch.', 999);

-- What cars of the same model needed across every Carage workshop: for each
-- schedule item, how many cars had it done and the median odometer at the
-- first time. Only aggregates, and only where 5 or more cars back a figure.
create or replace function public.owner_car_insights(p_car uuid)
returns table (item_key text, cars integer, median_first_km integer, model_label text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c record;
begin
  select oc.model_id, oc.make_id, lower(oc.model_text) as model_text,
         coalesce(mo.name, oc.model_text) as label
  into c
  from public.owner_cars oc
  left join public.vehicle_models mo on mo.id = oc.model_id
  where oc.id = p_car and oc.user_id = (select auth.uid());
  if not found or (c.model_id is null and c.model_text is null) then
    return;
  end if;

  return query
  with peers as (
    select v.id from public.vehicles v
    where (c.model_id is not null and v.model_id = c.model_id)
       or (c.model_id is null and lower(v.model_text) = c.model_text)
  ),
  items as (
    select distinct on (s.item_key) s.item_key, s.match_pattern
    from public.service_schedule_items s
    where s.make_id is null and s.match_pattern <> '^$'
    order by s.item_key, s.fuel_type nulls first
  ),
  firsts as (
    select i.item_key, j.vehicle_id, min(j.odometer_km) as km
    from items i
    join public.job_card_lines l on l.description ~* i.match_pattern
    join public.job_cards j on j.id = l.job_card_id
    where j.vehicle_id in (select id from peers) and j.odometer_km > 0
    group by i.item_key, j.vehicle_id
  )
  select f.item_key, count(*)::integer,
         (percentile_cont(0.5) within group (order by f.km))::integer,
         c.label
  from firsts f
  group by f.item_key
  having count(*) >= 5;
end;
$$;
grant execute on function public.owner_car_insights(uuid) to authenticated;

-- Reminder consent, recorded against every workshop customer record the
-- owner is linked to (DPDP: the latest row per purpose wins).
create or replace function public.owner_set_consent(p_purpose public.consent_purpose, p_granted boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.customer_consents (workshop_id, customer_id, purpose, granted, channel, recorded_by)
  select l.workshop_id, l.customer_id, p_purpose, p_granted, 'drvyn_app', (select auth.uid())
  from public.owner_links l
  where l.user_id = (select auth.uid());
$$;
grant execute on function public.owner_set_consent(public.consent_purpose, boolean) to authenticated;

-- The owner's own choices, kept for the app even with no workshop link.
create table public.owner_settings (
  user_id            uuid primary key references auth.users (id) on delete cascade,
  reminders_on       boolean not null default true,
  updated_at         timestamptz not null default now()
);
alter table public.owner_settings enable row level security;
create policy "owners manage their settings" on public.owner_settings for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
