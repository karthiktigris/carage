-- Carage foundation: tenancy (workshops), membership, shared helpers.
-- Every tenant-owned row carries workshop_id; row-level security (see the
-- rls migration) only exposes rows of workshops the signed-in user belongs to.

create extension if not exists citext with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------------
-- Shared enums
-- ---------------------------------------------------------------------------
create type public.member_role as enum ('owner', 'manager', 'advisor', 'technician', 'accounts', 'viewer');
create type public.customer_type as enum ('individual', 'company');
create type public.fuel_type as enum ('petrol', 'diesel', 'cng', 'lpg', 'electric', 'hybrid', 'other');
create type public.vin_status as enum ('pending', 'captured', 'verified');
create type public.line_type as enum ('labour', 'part');
create type public.record_source as enum ('carage', 'okmechanic');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Workshops (one row per garage; franchises are separate workshops)
-- ---------------------------------------------------------------------------
create table public.workshops (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  name        text not null,
  legal_name  text,
  gstin       text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z0-9]{13}$'),
  phone       text,
  email       text,
  address     text,
  city        text,
  state       text,
  pincode     text check (pincode is null or pincode ~ '^[1-9][0-9]{5}$'),
  timezone    text not null default 'Asia/Kolkata',
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger workshops_updated_at before update on public.workshops
  for each row execute function public.set_updated_at();

create table public.workshop_members (
  workshop_id uuid not null references public.workshops (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        public.member_role not null,
  created_at  timestamptz not null default now(),
  primary key (workshop_id, user_id)
);
create index workshop_members_user_idx on public.workshop_members (user_id);

-- Membership checks used by RLS policies. SECURITY DEFINER so policies on
-- workshop_members itself don't recurse.
create or replace function public.is_workshop_member(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workshop_members m
    where m.workshop_id = ws and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.has_workshop_role(ws uuid, roles public.member_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workshop_members m
    where m.workshop_id = ws
      and m.user_id = (select auth.uid())
      and m.role = any (roles)
  );
$$;

revoke all on function public.is_workshop_member(uuid) from public, anon;
revoke all on function public.has_workshop_role(uuid, public.member_role[]) from public, anon;
grant execute on function public.is_workshop_member(uuid) to authenticated, service_role;
grant execute on function public.has_workshop_role(uuid, public.member_role[]) to authenticated, service_role;
