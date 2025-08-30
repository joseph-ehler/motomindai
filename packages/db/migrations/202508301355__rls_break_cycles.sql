-- Break RLS cycles by using SECURITY DEFINER helpers in garages and vehicles policies

-- Ensure helper functions exist (idempotent)
create or replace function public.is_member_of_garage(gid uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.garage_members gm
    where gm.garage_id = gid
      and gm.user_id = auth.uid()
  );
$$;
alter function public.is_member_of_garage(uuid) owner to postgres;
grant execute on function public.is_member_of_garage(uuid) to authenticated, anon;

create or replace function public.is_owner_or_manager_of_garage(gid uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.garage_members gm
    where gm.garage_id = gid
      and gm.user_id = auth.uid()
      and gm.role in ('owner','manager')
  );
$$;
alter function public.is_owner_or_manager_of_garage(uuid) owner to postgres;
grant execute on function public.is_owner_or_manager_of_garage(uuid) to authenticated, anon;

create or replace function public.is_owner_of_garage(gid uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.garage_members gm
    where gm.garage_id = gid
      and gm.user_id = auth.uid()
      and gm.role = 'owner'
  );
$$;
alter function public.is_owner_of_garage(uuid) owner to postgres;
grant execute on function public.is_owner_of_garage(uuid) to authenticated, anon;

-- Garages: replace membership-based policies to use helpers
alter table public.garages enable row level security;

drop policy if exists "garages_select_members" on public.garages;
create policy "garages_select_members"
on public.garages
for select to authenticated
using (public.is_member_of_garage(garages.id));

-- keep insert self policy if present; otherwise create it
drop policy if exists "garages_insert_by_self" on public.garages;
create policy "garages_insert_by_self"
on public.garages
for insert to authenticated
with check (created_by = auth.uid());

-- update and delete using helpers
drop policy if exists "garages_update_owner_manager" on public.garages;
create policy "garages_update_owner_manager"
on public.garages
for update to authenticated
using (public.is_owner_or_manager_of_garage(garages.id))
with check (public.is_owner_or_manager_of_garage(garages.id));

drop policy if exists "garages_delete_owner" on public.garages;
create policy "garages_delete_owner"
on public.garages
for delete to authenticated
using (public.is_owner_of_garage(garages.id));

-- Vehicles: switch to helper-based membership checks for assigned vehicles
alter table public.vehicles enable row level security;

drop policy if exists "vehicles_select_members" on public.vehicles;
create policy "vehicles_select_members"
on public.vehicles
for select to authenticated
using (
  vehicles.garage_id is not null and public.is_member_of_garage(vehicles.garage_id)
);

drop policy if exists "vehicles_insert_owner_manager" on public.vehicles;
create policy "vehicles_insert_owner_manager"
on public.vehicles
for insert to authenticated
with check (
  vehicles.garage_id is not null and public.is_owner_or_manager_of_garage(vehicles.garage_id)
);

-- Replace update policy to use helper for assigned vehicles; keep unassigned creator rule separately
drop policy if exists "vehicles_update_visible_with_target_check" on public.vehicles;
create policy "vehicles_update_visible_with_target_check"
on public.vehicles
for update to authenticated
using (
  (vehicles.garage_id is null and vehicles.created_by = auth.uid())
  or (vehicles.garage_id is not null and public.is_owner_or_manager_of_garage(vehicles.garage_id))
)
with check (
  (vehicles.garage_id is null and vehicles.created_by = auth.uid())
  or (vehicles.garage_id is not null and public.is_owner_or_manager_of_garage(vehicles.garage_id))
);

drop policy if exists "vehicles_delete_owner_manager" on public.vehicles;
create policy "vehicles_delete_owner_manager"
on public.vehicles
for delete to authenticated
using (
  vehicles.garage_id is not null and public.is_owner_or_manager_of_garage(vehicles.garage_id)
);

-- Ensure owner auto-membership trigger runs with postgres owner to bypass RLS
alter function public.handle_new_garage_owner() owner to postgres;
