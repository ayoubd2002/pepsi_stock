-- Depot app: central copy of every device's data.
-- Every row belongs to one owner (the signed-in manager). RLS lets each user
-- see and write only their own rows, so the project can later serve several depots.
-- updated_at is set by the server, never by the device clock.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

-- helper: shared columns + owner + trigger + RLS for one table
create or replace function public._depot_setup(tbl text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  execute format('alter table public.%I enable row level security', tbl);
  execute format('create index if not exists %I on public.%I (owner_id, updated_at)', tbl || '_owner_updated_idx', tbl);
  execute format('drop trigger if exists set_updated_at on public.%I', tbl);
  execute format('create trigger set_updated_at before insert or update on public.%I for each row execute function public.set_updated_at()', tbl);
  execute format('drop policy if exists owner_select on public.%I', tbl);
  execute format('drop policy if exists owner_insert on public.%I', tbl);
  execute format('drop policy if exists owner_update on public.%I', tbl);
  execute format('create policy owner_select on public.%I for select to authenticated using ((select auth.uid()) = owner_id)', tbl);
  execute format('create policy owner_insert on public.%I for insert to authenticated with check ((select auth.uid()) = owner_id)', tbl);
  execute format('create policy owner_update on public.%I for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id)', tbl);
  -- no delete policy: rows are archived (deleted = 1), never removed
end;
$$;

create table if not exists public.settings (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted smallint not null default 0,
  depot_name text not null default '',
  phone text not null default '',
  address text not null default ''
);

create table if not exists public.products (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted smallint not null default 0,
  name text not null,
  flavor text not null default '',
  size text not null default '',
  units_per_case integer not null default 0,
  sale_price bigint not null default 0,
  purchase_price bigint not null default 0,
  min_stock integer not null default 0
);

create table if not exists public.workers (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted smallint not null default 0,
  name text not null,
  phone text not null default '',
  start_date date,
  monthly_salary bigint not null default 0
);

create table if not exists public.customers (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted smallint not null default 0,
  name text not null,
  phone text not null default '',
  address text not null default '',
  worker_id uuid not null
);

create table if not exists public.stock_movements (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted smallint not null default 0,
  product_id uuid not null,
  qty integer not null,
  type text not null check (type in ('purchase', 'load', 'return', 'damaged', 'adjust')),
  trip_id uuid,
  unit_cost bigint not null default 0,
  date date not null,
  note text not null default ''
);

create table if not exists public.trips (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted smallint not null default 0,
  worker_id uuid not null,
  date date not null,
  status text not null check (status in ('open', 'settled')),
  total_sales bigint not null default 0,
  new_debts bigint not null default 0,
  collected_debts bigint not null default 0,
  expected_amount bigint not null default 0,
  delivered_amount bigint not null default 0,
  shortage bigint not null default 0
);

create table if not exists public.trip_items (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted smallint not null default 0,
  trip_id uuid not null,
  product_id uuid not null,
  qty_loaded integer not null,
  qty_returned integer not null default 0,
  unit_price bigint not null,
  unit_cost bigint not null default 0,
  price_overridden smallint not null default 0
);

create table if not exists public.debt_movements (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted smallint not null default 0,
  customer_id uuid not null,
  trip_id uuid,
  amount bigint not null,
  date date not null,
  note text not null default ''
);

create table if not exists public.worker_deductions (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted smallint not null default 0,
  worker_id uuid not null,
  date date not null,
  type text not null check (type in ('advance', 'shortage', 'absence', 'other')),
  amount bigint not null,
  trip_id uuid,
  note text not null default ''
);

create table if not exists public.salary_payments (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted smallint not null default 0,
  worker_id uuid not null,
  month text not null,
  base_salary bigint not null,
  total_deductions bigint not null default 0,
  net_paid bigint not null,
  paid_at timestamptz not null
);

create table if not exists public.cash_movements (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted smallint not null default 0,
  date date not null,
  type text not null check (type in ('in', 'out')),
  amount bigint not null,
  category text not null,
  ref_id uuid,
  note text not null default ''
);

select public._depot_setup(t) from unnest(array[
  'settings', 'products', 'workers', 'customers', 'stock_movements', 'trips', 'trip_items',
  'debt_movements', 'worker_deductions', 'salary_payments', 'cash_movements'
]) as t;

drop function public._depot_setup(text);
