-- Login with accounts and roles.
-- The manager (admin) creates the accounts; only sellers (and admins) can sign in.
-- Drivers are workers without an account.
--
-- admin  : reads and writes everything, manages accounts (through the manage-users function)
-- seller : products and stock (read), trips, customers and debts (read/write);
--          writes the cash, stock and deduction rows that trips and debt payments create,
--          but cannot read cash, salaries, deductions or reports.
--
-- The public (anon) key alone no longer reads or writes anything.

-- Worker kind: driver or seller
alter table public.workers add column if not exists kind text not null default 'seller'
  check (kind in ('driver', 'seller'));

-- Accounts (one per auth user). Written only by the manage-users function (service role).
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9._-]{3,30}$'),
  role text not null check (role in ('admin', 'seller')),
  worker_id uuid,
  display_name text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop trigger if exists set_updated_at on public.profiles;
create trigger set_updated_at before update on public.profiles for each row execute function public.set_updated_at();

-- Role of the signed-in user ('' when none or disabled). security definer: reads profiles past RLS.
create or replace function public.app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.role from public.profiles p where p.id = auth.uid() and p.active), '')
$$;
revoke all on function public.app_role() from public, anon;
grant execute on function public.app_role() to authenticated;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.app_role()) = 'admin');

-- Who created a row (kept from the device's session).
do $$
declare t text;
begin
  foreach t in array array[
    'settings', 'products', 'workers', 'customers', 'stock_movements', 'trips', 'trip_items',
    'debt_movements', 'worker_deductions', 'salary_payments', 'cash_movements'
  ] loop
    execute format('alter table public.%I alter column owner_id set default auth.uid()', t);
    execute format('drop policy if exists app_select on public.%I', t);
    execute format('drop policy if exists app_insert on public.%I', t);
    execute format('drop policy if exists app_update on public.%I', t);
    execute format('drop policy if exists admin_all on public.%I', t);
    execute format('drop policy if exists seller_select on public.%I', t);
    execute format('drop policy if exists seller_insert on public.%I', t);
    execute format('drop policy if exists seller_update on public.%I', t);
    -- admin: everything (no delete: rows are archived)
    execute format($p$create policy admin_all on public.%I for all to authenticated
      using ((select public.app_role()) = 'admin') with check ((select public.app_role()) = 'admin')$p$, t);
  end loop;

  -- seller: read
  foreach t in array array['settings', 'products', 'workers', 'customers', 'stock_movements', 'trips', 'trip_items', 'debt_movements'] loop
    execute format($p$create policy seller_select on public.%I for select to authenticated
      using ((select public.app_role()) = 'seller')$p$, t);
  end loop;
  -- seller: rows they wrote themselves in tables they cannot read (needed for upserts)
  foreach t in array array['cash_movements', 'worker_deductions'] loop
    execute format($p$create policy seller_select on public.%I for select to authenticated
      using ((select public.app_role()) = 'seller' and owner_id = (select auth.uid()))$p$, t);
  end loop;
  -- seller: write
  foreach t in array array['customers', 'stock_movements', 'trips', 'trip_items', 'debt_movements', 'cash_movements', 'worker_deductions'] loop
    execute format($p$create policy seller_insert on public.%I for insert to authenticated
      with check ((select public.app_role()) = 'seller')$p$, t);
  end loop;
  foreach t in array array['customers', 'trips', 'trip_items', 'debt_movements'] loop
    execute format($p$create policy seller_update on public.%I for update to authenticated
      using ((select public.app_role()) = 'seller') with check ((select public.app_role()) = 'seller')$p$, t);
  end loop;
  -- stock / cash / deductions: a seller may only change rows they created
  foreach t in array array['stock_movements', 'cash_movements', 'worker_deductions'] loop
    execute format($p$create policy seller_update on public.%I for update to authenticated
      using ((select public.app_role()) = 'seller' and owner_id = (select auth.uid()))
      with check ((select public.app_role()) = 'seller' and owner_id = (select auth.uid()))$p$, t);
  end loop;
end;
$$;
