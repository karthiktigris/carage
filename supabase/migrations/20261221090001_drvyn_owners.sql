-- DRVYN, the app for vehicle owners: owner accounts, their garage, and the
-- link between an owner's login and the customer records workshops keep.
--
-- How an owner gets to see a workshop's records of their car:
--   * They sign in with the mobile number (or email) the workshop has on file,
--     confirmed by a one-time code: link_owner_accounts() links every customer
--     record with that number.
--   * Or a workshop sends them a DRVYN invite link (create_owner_invite);
--     opening it while signed in links that one customer record.
-- Typing a number plate never shows anyone's history: a car added by hand is
-- the owner's own record only.
--
-- Owners never read workshop tables directly. The owner_* functions below
-- return just their own cars and history, so the staff policies stay as they are.

-- ---------------------------------------------------------------------------
-- Links between an owner's login and workshop customer records
-- ---------------------------------------------------------------------------
create table public.owner_links (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  workshop_id  uuid not null references public.workshops (id) on delete cascade,
  customer_id  uuid not null,
  linked_via   text not null check (linked_via in ('phone', 'email', 'invite')),
  created_at   timestamptz not null default now(),
  unique (user_id, customer_id),
  foreign key (customer_id, workshop_id) references public.customers (id, workshop_id) on delete cascade
);
create index owner_links_customer_idx on public.owner_links (customer_id);

alter table public.owner_links enable row level security;
create policy "owners read their links" on public.owner_links for select to authenticated
  using (user_id = (select auth.uid()));
-- Workshop office staff can see which of their customers use DRVYN.
create policy "staff read links" on public.owner_links for select to authenticated
  using (public.has_workshop_role(workshop_id, array['owner','manager','advisor','accounts','viewer']::public.member_role[]));

-- ---------------------------------------------------------------------------
-- Invite links a workshop sends to a customer (WhatsApp or by hand)
-- ---------------------------------------------------------------------------
create table public.owner_invites (
  id           uuid primary key default gen_random_uuid(),
  workshop_id  uuid not null references public.workshops (id) on delete cascade,
  customer_id  uuid not null,
  token_hash   text not null unique,
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '30 days',
  used_at      timestamptz,
  used_by      uuid references auth.users (id) on delete set null,
  foreign key (customer_id, workshop_id) references public.customers (id, workshop_id) on delete cascade
);
alter table public.owner_invites enable row level security;
create policy "staff read invites" on public.owner_invites for select to authenticated
  using (public.has_workshop_role(workshop_id, array['owner','manager','advisor']::public.member_role[]));

-- ---------------------------------------------------------------------------
-- The owner's garage: one row per car per owner
-- ---------------------------------------------------------------------------
create table public.owner_cars (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null references auth.users (id) on delete cascade,
  -- set only when the car came from a linked workshop record
  identity_id           uuid references public.vehicle_identities (id) on delete set null,
  registration_no       text not null check (registration_no ~ '^[A-Z0-9]+$'),
  vin                   text check (vin is null or public.vin_is_well_formed(vin)),
  make_id               uuid references public.vehicle_makes (id),
  model_id              uuid references public.vehicle_models (id),
  variant_id            uuid references public.vehicle_variants (id),
  make_text             text,
  model_text            text,
  fuel_type             public.fuel_type,
  transmission          text,
  manufacture_year      smallint check (manufacture_year between 1950 and 2100),
  odometer_km           integer check (odometer_km >= 0),
  odometer_recorded_on  date,
  insurance_expiry_on   date,
  puc_expiry_on         date,
  battery_fitted_on     date,
  sold_on               date,  -- set when the owner marks it sold; hidden from the garage
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create unique index owner_cars_user_identity_key on public.owner_cars (user_id, identity_id) where identity_id is not null;
create index owner_cars_user_idx on public.owner_cars (user_id);
create trigger owner_cars_updated_at before update on public.owner_cars
  for each row execute function public.set_updated_at();

alter table public.owner_cars enable row level security;
create policy "owners read their cars" on public.owner_cars for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owners add cars" on public.owner_cars for insert to authenticated
  with check (user_id = (select auth.uid()) and identity_id is null);
create policy "owners update their cars" on public.owner_cars for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "owners delete hand-added cars" on public.owner_cars for delete to authenticated
  using (user_id = (select auth.uid()) and identity_id is null);

-- The workshop link can't be set or moved by the owner.
create or replace function public.owner_cars_keep_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.identity_id is distinct from old.identity_id and current_user = 'authenticated' then
    raise exception 'The workshop link of a car cannot be changed' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
create trigger owner_cars_keep_identity before update on public.owner_cars
  for each row execute function public.owner_cars_keep_identity();

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Supabase stores phones as digits with the country code ("919876543210").
create or replace function public.indian_mobile_from_auth(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when d ~ '^91[6-9][0-9]{9}$' then substr(d, 3)
    when d ~ '^[6-9][0-9]{9}$' then d
  end
  from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as d) x;
$$;

-- Customer records the current user is linked to.
create or replace function public.my_owner_customer_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select l.customer_id from public.owner_links l where l.user_id = (select auth.uid());
$$;

-- Adds an owner_cars row for each workshop vehicle of the user's linked
-- customers that the garage doesn't have yet (one per car, across outlets).
create or replace function public.sync_owner_cars(p_user uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  insert into public.owner_cars (
    user_id, identity_id, registration_no, vin, make_id, model_id, variant_id, make_text, model_text,
    fuel_type, transmission, manufacture_year, odometer_km, odometer_recorded_on, insurance_expiry_on, puc_expiry_on)
  select distinct on (v.identity_id)
    p_user, v.identity_id, v.registration_no, v.vin, v.make_id, v.model_id, v.variant_id, v.make_text, v.model_text,
    v.fuel_type, v.transmission, v.manufacture_year, v.odometer_km, v.odometer_recorded_on, v.insurance_expiry_on, v.puc_expiry_on
  from public.vehicles v
  join public.owner_links l on l.customer_id = v.customer_id and l.user_id = p_user
  where v.identity_id is not null
    and not exists (select 1 from public.owner_cars c where c.user_id = p_user and c.identity_id = v.identity_id)
  order by v.identity_id, v.updated_at desc
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.sync_owner_cars(uuid) from public, anon, authenticated;

-- Links customer records whose mobile number (or email) matches the user's
-- confirmed sign-in, then fills the garage. Called after every owner sign-in.
create or replace function public.link_owner_accounts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  u record;
  mobile text;
begin
  if uid is null then
    raise exception 'Sign in first' using errcode = 'insufficient_privilege';
  end if;
  select phone, phone_confirmed_at, email, email_confirmed_at into u from auth.users where id = uid;
  mobile := case when u.phone_confirmed_at is not null then public.indian_mobile_from_auth(u.phone) end;

  if mobile is not null then
    insert into public.owner_links (user_id, workshop_id, customer_id, linked_via)
    select uid, c.workshop_id, c.id, 'phone' from public.customers c where c.phone = mobile
    on conflict (user_id, customer_id) do nothing;
  end if;
  if u.email is not null and u.email_confirmed_at is not null then
    insert into public.owner_links (user_id, workshop_id, customer_id, linked_via)
    select uid, c.workshop_id, c.id, 'email' from public.customers c where c.email = u.email::extensions.citext
    on conflict (user_id, customer_id) do nothing;
  end if;

  return public.sync_owner_cars(uid);
end;
$$;
grant execute on function public.link_owner_accounts() to authenticated;

-- A workshop creates an invite for one of its customers. Returns the token
-- (shown once, only its hash is kept).
create or replace function public.create_owner_invite(p_customer uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws uuid;
  token text;
begin
  select workshop_id into ws from public.customers where id = p_customer;
  if ws is null or not public.has_workshop_role(ws, array['owner','manager','advisor']::public.member_role[]) then
    raise exception 'Not allowed to invite this customer' using errcode = 'insufficient_privilege';
  end if;
  token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.owner_invites (workshop_id, customer_id, token_hash, created_by)
  values (ws, p_customer, encode(sha256(convert_to(token, 'UTF8')), 'hex'), (select auth.uid()));
  return token;
end;
$$;
grant execute on function public.create_owner_invite(uuid) to authenticated;

-- What an invite is for, before it's accepted (shown on the invite page).
create or replace function public.owner_invite_preview(p_token text)
returns table (workshop_name text, customer_first_name text, cars integer, valid boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select w.name,
         split_part(c.name, ' ', 1),
         (select count(*)::integer from public.vehicles v where v.customer_id = c.id),
         (i.used_at is null and i.expires_at > now())
  from public.owner_invites i
  join public.customers c on c.id = i.customer_id
  join public.workshops w on w.id = i.workshop_id
  where i.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
$$;
grant execute on function public.owner_invite_preview(text) to anon, authenticated;

create or replace function public.accept_owner_invite(p_token text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  inv record;
begin
  if uid is null then
    raise exception 'Sign in first' using errcode = 'insufficient_privilege';
  end if;
  select * into inv from public.owner_invites
  where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
  for update;
  if inv.id is null then
    raise exception 'This invite link is not valid' using errcode = 'invalid_parameter_value';
  end if;
  if inv.used_at is not null and inv.used_by is distinct from uid then
    raise exception 'This invite link has already been used' using errcode = 'invalid_parameter_value';
  end if;
  if inv.used_at is null and inv.expires_at <= now() then
    raise exception 'This invite link has expired. Ask the workshop for a new one' using errcode = 'invalid_parameter_value';
  end if;
  update public.owner_invites set used_at = coalesce(used_at, now()), used_by = uid where id = inv.id;
  insert into public.owner_links (user_id, workshop_id, customer_id, linked_via)
  values (uid, inv.workshop_id, inv.customer_id, 'invite')
  on conflict (user_id, customer_id) do nothing;
  return public.sync_owner_cars(uid);
end;
$$;
grant execute on function public.accept_owner_invite(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Reads for the owner app
-- ---------------------------------------------------------------------------

-- Workshop facts about each linked car in the user's garage: the freshest
-- odometer, due dates and visit counts from the outlets they're linked to.
create or replace function public.owner_garage()
returns table (
  car_id uuid,
  workshop_odometer_km integer,
  workshop_odometer_on date,
  next_service_due_on date,
  insurance_expiry_on date,
  puc_expiry_on date,
  visits integer,
  last_visit_on date,
  workshops jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id,
         (array_agg(v.odometer_km order by v.odometer_recorded_on desc nulls last) filter (where v.odometer_km is not null))[1],
         max(v.odometer_recorded_on),
         max(v.next_service_due_on),
         max(v.insurance_expiry_on),
         max(v.puc_expiry_on),
         (select count(*)::integer from public.job_cards j
            where j.vehicle_id = any (array_agg(v.id)) and j.customer_id in (select public.my_owner_customer_ids())),
         (select max(j.opened_at)::date from public.job_cards j
            where j.vehicle_id = any (array_agg(v.id)) and j.customer_id in (select public.my_owner_customer_ids())),
         jsonb_agg(distinct jsonb_build_object('id', w.id, 'name', w.name, 'vehicle_id', v.id))
  from public.owner_cars c
  join public.vehicles v on v.identity_id = c.identity_id
                        and v.customer_id in (select public.my_owner_customer_ids())
  join public.workshops w on w.id = v.workshop_id
  where c.user_id = (select auth.uid())
  group by c.id;
$$;
grant execute on function public.owner_garage() to authenticated;

-- Service history of one of the user's cars. The owner's own visits come with
-- amounts; visits by an earlier owner (before the owner's first visit) come
-- without them; visits by anyone after them are never shown.
create or replace function public.owner_car_history(p_car uuid)
returns table (
  job_id uuid,
  opened_at timestamptz,
  workshop_name text,
  job_no text,
  odometer_km integer,
  department text,
  status public.job_status,
  customer_remark text,
  total_amount numeric,
  own_visit boolean,
  labour text[],
  parts text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  with car as (
    select c.identity_id from public.owner_cars c
    where c.id = p_car and c.user_id = (select auth.uid()) and c.identity_id is not null
  ),
  jobs as (
    select j.*, (j.customer_id in (select public.my_owner_customer_ids())) as mine
    from public.job_cards j
    join public.vehicles v on v.id = j.vehicle_id
    where v.identity_id = (select identity_id from car)
      and j.status <> 'cancelled'
  ),
  first_own as (select min(opened_at) as at from jobs where mine)
  select j.id, j.opened_at, w.name, j.job_no, j.odometer_km, j.department, j.status, j.customer_remark,
         case when j.mine then j.total_amount end,
         j.mine,
         coalesce((select array_agg(l.description order by l.created_at) from public.job_card_lines l
                   where l.job_card_id = j.id and l.line_type = 'labour'), '{}'),
         coalesce((select array_agg(l.description order by l.created_at) from public.job_card_lines l
                   where l.job_card_id = j.id and l.line_type = 'part'), '{}')
  from jobs j
  join public.workshops w on w.id = j.workshop_id
  where j.mine or j.opened_at < (select at from first_own)
  order by j.opened_at desc;
$$;
grant execute on function public.owner_car_history(uuid) to authenticated;
