-- Align garages and vehicles policies to helper functions (idempotent)

-- Helper functions (idempotent)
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

-- Ensure auto-owner trigger runs with superuser to bypass RLS on insert (safe if function missing)
DO $$
BEGIN
  ALTER FUNCTION public.handle_new_garage_owner() OWNER TO postgres;
EXCEPTION WHEN undefined_function THEN
  -- ignore if function not present
  NULL;
END $$;

-- Garages policies -> helper-based
alter table public.garages enable row level security;

-- Drop legacy/owner-only policies if present
DROP POLICY IF EXISTS "garages_select_own" ON public.garages;
DROP POLICY IF EXISTS "garages_insert_own" ON public.garages;
DROP POLICY IF EXISTS "garages_update_own" ON public.garages;
DROP POLICY IF EXISTS "garages_delete_own" ON public.garages;

-- Create helper-based policies
DROP POLICY IF EXISTS "garages_select_members" ON public.garages;
CREATE POLICY "garages_select_members"
ON public.garages
FOR SELECT TO authenticated
USING (public.is_member_of_garage(garages.id));

DROP POLICY IF EXISTS "garages_insert_by_self" ON public.garages;
CREATE POLICY "garages_insert_by_self"
ON public.garages
FOR INSERT TO authenticated
WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "garages_update_owner_manager" ON public.garages;
CREATE POLICY "garages_update_owner_manager"
ON public.garages
FOR UPDATE TO authenticated
USING (public.is_owner_or_manager_of_garage(garages.id))
WITH CHECK (public.is_owner_or_manager_of_garage(garages.id));

DROP POLICY IF EXISTS "garages_delete_owner" ON public.garages;
CREATE POLICY "garages_delete_owner"
ON public.garages
FOR DELETE TO authenticated
USING (public.is_owner_of_garage(garages.id));

-- Vehicles policies -> helper-based for assigned vehicles, preserve creator-only for unassigned
alter table public.vehicles enable row level security;

-- Drop legacy policies that conflict
DROP POLICY IF EXISTS "vehicles_select_own" ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_insert_own" ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_delete_own" ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_update_own" ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_select_creator_unassigned" ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_insert_creator_unassigned" ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_update_creator_unassigned" ON public.vehicles;

-- Recreate unassigned creator policies
CREATE POLICY "vehicles_select_creator_unassigned"
ON public.vehicles
FOR SELECT TO authenticated
USING (vehicles.garage_id IS NULL AND vehicles.created_by = auth.uid());

CREATE POLICY "vehicles_insert_creator_unassigned"
ON public.vehicles
FOR INSERT TO authenticated
WITH CHECK (vehicles.garage_id IS NULL AND vehicles.created_by = auth.uid());

-- Assigned vehicles: membership helper-based
DROP POLICY IF EXISTS "vehicles_select_members" ON public.vehicles;
CREATE POLICY "vehicles_select_members"
ON public.vehicles
FOR SELECT TO authenticated
USING (
  vehicles.garage_id IS NOT NULL AND public.is_member_of_garage(vehicles.garage_id)
);

DROP POLICY IF EXISTS "vehicles_insert_owner_manager" ON public.vehicles;
CREATE POLICY "vehicles_insert_owner_manager"
ON public.vehicles
FOR INSERT TO authenticated
WITH CHECK (
  vehicles.garage_id IS NOT NULL AND public.is_owner_or_manager_of_garage(vehicles.garage_id)
);

DROP POLICY IF EXISTS "vehicles_update_visible_with_target_check" ON public.vehicles;
CREATE POLICY "vehicles_update_visible_with_target_check"
ON public.vehicles
FOR UPDATE TO authenticated
USING (
  (vehicles.garage_id IS NULL AND vehicles.created_by = auth.uid())
  OR (vehicles.garage_id IS NOT NULL AND public.is_owner_or_manager_of_garage(vehicles.garage_id))
)
WITH CHECK (
  (vehicles.garage_id IS NULL AND vehicles.created_by = auth.uid())
  OR (vehicles.garage_id IS NOT NULL AND public.is_owner_or_manager_of_garage(vehicles.garage_id))
);

DROP POLICY IF EXISTS "vehicles_delete_owner_manager" ON public.vehicles;
CREATE POLICY "vehicles_delete_owner_manager"
ON public.vehicles
FOR DELETE TO authenticated
USING (
  vehicles.garage_id IS NOT NULL AND public.is_owner_or_manager_of_garage(vehicles.garage_id)
);
