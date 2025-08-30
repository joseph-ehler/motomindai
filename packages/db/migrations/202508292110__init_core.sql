-- init core tables for garages and vehicles
-- mobile-first, simple ownership model (created_by). membership can be added later.

create extension if not exists pgcrypto;

-- garages
create table if not exists public.garages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.garages enable row level security;

drop policy if exists "garages_select_own" on public.garages;
create policy "garages_select_own"
  on public.garages
  for select
  to authenticated
  using (auth.uid() = created_by);

drop policy if exists "garages_insert_own" on public.garages;
create policy "garages_insert_own"
  on public.garages
  for insert
  to authenticated
  with check (auth.uid() = created_by);

drop policy if exists "garages_update_own" on public.garages;
create policy "garages_update_own"
  on public.garages
  for update
  to authenticated
  using (auth.uid() = created_by);

drop policy if exists "garages_delete_own" on public.garages;
create policy "garages_delete_own"
  on public.garages
  for delete
  to authenticated
  using (auth.uid() = created_by);

-- vehicles
create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  garage_id uuid references public.garages(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.vehicles enable row level security;

drop policy if exists "vehicles_select_own" on public.vehicles;
create policy "vehicles_select_own"
  on public.vehicles
  for select
  to authenticated
  using (auth.uid() = created_by);

drop policy if exists "vehicles_insert_own" on public.vehicles;
create policy "vehicles_insert_own"
  on public.vehicles
  for insert
  to authenticated
  with check (auth.uid() = created_by);

drop policy if exists "vehicles_update_own" on public.vehicles;
create policy "vehicles_update_own"
  on public.vehicles
  for update
  to authenticated
  using (auth.uid() = created_by);

drop policy if exists "vehicles_delete_own" on public.vehicles;
create policy "vehicles_delete_own"
  on public.vehicles
  for delete
  to authenticated
  using (auth.uid() = created_by);
