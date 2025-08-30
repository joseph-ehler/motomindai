-- Simplify garage_members RLS to avoid recursion/cycles
-- Only self-visible/selectable; management via service_role or triggers

alter table public.garage_members enable row level security;

-- Drop previous policies
DROP POLICY IF EXISTS "members_select_visible_to_members" ON public.garage_members;
DROP POLICY IF EXISTS "members_insert_owner_manager" ON public.garage_members;
DROP POLICY IF EXISTS "members_insert_owner_only" ON public.garage_members;
DROP POLICY IF EXISTS "members_update_owner_only" ON public.garage_members;
DROP POLICY IF EXISTS "members_delete_owner_or_self" ON public.garage_members;

-- Recreate minimal, non-recursive policies
CREATE POLICY "gm_select_self"
ON public.garage_members
FOR SELECT TO authenticated
USING (garage_members.user_id = auth.uid());

-- No INSERT policy for authenticated; inserts via trigger (superuser) or service_role only
-- No UPDATE policy for authenticated

CREATE POLICY "gm_delete_self"
ON public.garage_members
FOR DELETE TO authenticated
USING (garage_members.user_id = auth.uid());
