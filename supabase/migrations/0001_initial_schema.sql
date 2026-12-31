-- EzyGadai Syariah: multi-tenant foundation
create extension if not exists pgcrypto;

create type public.member_role as enum ('owner','admin','appraiser','cashier','viewer');
create type public.collateral_category as enum ('gold','vehicle','electronics','other');
create type public.pledge_status as enum ('draft','active','due','redeemed','auction_process','closed','cancelled');

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_at timestamptz not null default now()
);
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text,
  created_at timestamptz not null default now()
);
create table public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.member_role not null default 'viewer',
  created_at timestamptz not null default now(),
  primary key (organization_id,user_id)
);
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_code text not null,
  full_name text not null,
  nik text,
  phone text,
  address text,
  created_at timestamptz not null default now(),
  unique (organization_id,customer_code),
  unique (organization_id,nik)
);
create table public.collaterals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null references public.customers(id),
  category public.collateral_category not null,
  name text not null,
  description text,
  condition_notes text,
  estimated_value numeric(18,2) not null default 0 check (estimated_value >= 0),
  metadata jsonb not null default '{}'::jsonb,
  photo_paths text[] not null default '{}',
  created_at timestamptz not null default now()
);
create table public.pledges (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null references public.customers(id),
  collateral_id uuid not null references public.collaterals(id),
  pledge_number text not null,
  principal_amount numeric(18,2) not null check (principal_amount > 0),
  appraisal_value numeric(18,2) not null check (appraisal_value >= 0),
  akad_type text not null default 'rahn',
  ujrah_amount numeric(18,2) not null default 0 check (ujrah_amount >= 0),
  ujrah_basis text,
  start_date date not null default current_date,
  due_date date not null,
  status public.pledge_status not null default 'draft',
  contract_version text,
  notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (organization_id,pledge_number),
  check (due_date >= start_date)
);
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  pledge_id uuid not null references public.pledges(id),
  receipt_number text not null,
  payment_type text not null check (payment_type in ('ujrah','principal','settlement','other')),
  amount numeric(18,2) not null check (amount > 0),
  paid_at timestamptz not null default now(),
  method text not null default 'cash',
  reference text,
  recorded_by uuid references auth.users(id),
  unique (organization_id,receipt_number)
);
create index customers_org_name_idx on public.customers(organization_id,full_name);
create index collaterals_org_idx on public.collaterals(organization_id);
create index pledges_org_status_due_idx on public.pledges(organization_id,status,due_date);
create index payments_org_date_idx on public.payments(organization_id,paid_at desc);

-- Helper: user must be a member of the organization.
create or replace function public.is_org_member(org_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.organization_members m where m.organization_id=org_id and m.user_id=auth.uid()) $$;

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.organization_members enable row level security;
alter table public.customers enable row level security;
alter table public.collaterals enable row level security;
alter table public.pledges enable row level security;
alter table public.payments enable row level security;

create policy "members can view their organizations" on public.organizations for select using (public.is_org_member(id));
create policy "users view own profile" on public.profiles for select using (id=auth.uid());
create policy "users update own profile" on public.profiles for update using (id=auth.uid());
create policy "members view memberships" on public.organization_members for select using (user_id=auth.uid() or public.is_org_member(organization_id));
create policy "members access customers" on public.customers for all using (public.is_org_member(organization_id)) with check (public.is_org_member(organization_id));
create policy "members access collateral" on public.collaterals for all using (public.is_org_member(organization_id)) with check (public.is_org_member(organization_id));
create policy "members access pledges" on public.pledges for all using (public.is_org_member(organization_id)) with check (public.is_org_member(organization_id));
create policy "members access payments" on public.payments for all using (public.is_org_member(organization_id)) with check (public.is_org_member(organization_id));

-- NOTE: organization creation + owner membership should be done by a trusted
-- server-side onboarding function in the next implementation phase, never by
-- exposing a service-role key in the browser.
