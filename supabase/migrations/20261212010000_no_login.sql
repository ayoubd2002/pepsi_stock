-- The manager chose to sync without logging in.
-- The app now talks to the database with the public (anon) key only.
-- WARNING: anyone who has the public key (it is inside the deployed app's files)
-- can read and change these tables. Deleting rows is still not allowed
-- (the app archives with deleted = 1). owner_id is kept, nullable, so login can be
-- re-enabled later without changing the tables.

do $$
declare
  t text;
begin
  foreach t in array array[
    'settings', 'products', 'workers', 'customers', 'stock_movements', 'trips', 'trip_items',
    'debt_movements', 'worker_deductions', 'salary_payments', 'cash_movements'
  ] loop
    execute format('alter table public.%I alter column owner_id drop not null', t);
    execute format('alter table public.%I alter column owner_id drop default', t);
    execute format('drop policy if exists owner_select on public.%I', t);
    execute format('drop policy if exists owner_insert on public.%I', t);
    execute format('drop policy if exists owner_update on public.%I', t);
    execute format('create policy app_select on public.%I for select to anon, authenticated using (true)', t);
    execute format('create policy app_insert on public.%I for insert to anon, authenticated with check (true)', t);
    execute format('create policy app_update on public.%I for update to anon, authenticated using (true) with check (true)', t);
  end loop;
end;
$$;
