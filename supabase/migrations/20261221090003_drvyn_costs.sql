-- DRVYN step 3: fuel and charging logs and other running costs, entered by
-- the owner. Workshop bills come from the service history, so they are not
-- typed in again here.
--
-- client_id is made on the phone when an entry is saved, so an entry saved
-- offline and sent twice when the signal returns is only stored once.

create type public.expense_category as enum (
  'insurance', 'tolls', 'parking', 'wash', 'service', 'repairs', 'tyres', 'accessories', 'fines', 'loan', 'other'
);

create table public.owner_fuel_logs (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null,
  car_id       uuid not null references public.owner_cars (id) on delete cascade,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  filled_on    date not null,
  odometer_km  integer check (odometer_km >= 0),
  quantity     numeric(8, 2) not null check (quantity > 0),
  unit         text not null check (unit in ('l', 'kg', 'kwh')),
  amount       numeric(10, 2) not null check (amount >= 0),
  full_tank    boolean not null default true,
  charger      text check (charger in ('home', 'public')),
  note         text,
  created_at   timestamptz not null default now(),
  unique (user_id, client_id),
  check (charger is null or unit = 'kwh')
);
create index owner_fuel_logs_car_idx on public.owner_fuel_logs (car_id, filled_on desc);

create table public.owner_expenses (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null,
  car_id       uuid not null references public.owner_cars (id) on delete cascade,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  spent_on     date not null,
  category     public.expense_category not null,
  amount       numeric(10, 2) not null check (amount >= 0),
  odometer_km  integer check (odometer_km >= 0),
  note         text,
  created_at   timestamptz not null default now(),
  unique (user_id, client_id)
);
create index owner_expenses_car_idx on public.owner_expenses (car_id, spent_on desc);

-- The owner of the car, and only them.
create or replace function public.owns_car(p_car uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.owner_cars c where c.id = p_car and c.user_id = (select auth.uid()));
$$;

alter table public.owner_fuel_logs enable row level security;
create policy "owners manage their fuel logs" on public.owner_fuel_logs for all to authenticated
  using (user_id = (select auth.uid()) and public.owns_car(car_id))
  with check (user_id = (select auth.uid()) and public.owns_car(car_id));

alter table public.owner_expenses enable row level security;
create policy "owners manage their expenses" on public.owner_expenses for all to authenticated
  using (user_id = (select auth.uid()) and public.owns_car(car_id))
  with check (user_id = (select auth.uid()) and public.owns_car(car_id));
