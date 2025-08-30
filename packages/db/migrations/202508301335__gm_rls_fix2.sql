-- Replace garage_members policies with non-recursive variants based on garages.created_by

alter table public.garage_members enable row level security;

drop policy if exists "members_select_visible_to_members" on public.garage_members;
create policy "members_select_visible_to_members"
on public.garage_members
for select to authenticated
using (
  garage_members.user_id = auth.uid()
  or exists (
    select 1 from public.garages g
    where g.id = garage_members.garage_id
      and g.created_by = auth.uid()
  )
);

drop policy if exists "members_insert_owner_manager" on public.garage_members;
drop policy if exists "members_insert_owner_only" on public.garage_members;
create policy "members_insert_owner_only"
on public.garage_members
for insert to authenticated
with check (
  exists (
    select 1 from public.garages g
    where g.id = garage_members.garage_id
      and g.created_by = auth.uid()
  )
);

drop policy if exists "members_update_owner_only" on public.garage_members;
create policy "members_update_owner_only"
on public.garage_members
for update to authenticated
using (
  exists (
    select 1 from public.garages g
    where g.id = garage_members.garage_id
      and g.created_by = auth.uid()
  )
);

drop policy if exists "members_delete_owner_or_self" on public.garage_members;
create policy "members_delete_owner_or_self"
on public.garage_members
for delete to authenticated
using (
  exists (
    select 1 from public.garages g
    where g.id = garage_members.garage_id
      and g.created_by = auth.uid()
  )
  or garage_members.user_id = auth.uid()
);
