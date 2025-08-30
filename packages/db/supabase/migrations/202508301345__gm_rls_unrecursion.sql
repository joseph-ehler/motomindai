-- Revert garage_members policies to non-recursive, function-based checks and set trigger owner

-- Helper: any membership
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

-- Helper: owner or manager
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

-- Helper: owner only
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

-- Policies on garage_members using helper functions (avoid self-reference via security definer)
alter table public.garage_members enable row level security;

drop policy if exists "members_select_visible_to_members" on public.garage_members;
create policy "members_select_visible_to_members"
on public.garage_members
for select to authenticated
using (public.is_member_of_garage(garage_members.garage_id));

drop policy if exists "members_insert_owner_manager" on public.garage_members;
drop policy if exists "members_insert_owner_only" on public.garage_members;
create policy "members_insert_owner_manager"
on public.garage_members
for insert to authenticated
with check (public.is_owner_or_manager_of_garage(garage_members.garage_id));

drop policy if exists "members_update_owner_only" on public.garage_members;
create policy "members_update_owner_only"
on public.garage_members
for update to authenticated
using (public.is_owner_of_garage(garage_members.garage_id));

drop policy if exists "members_delete_owner_or_self" on public.garage_members;
create policy "members_delete_owner_or_self"
on public.garage_members
for delete to authenticated
using (public.is_owner_of_garage(garage_members.garage_id) or garage_members.user_id = auth.uid());

-- Ensure the trigger that inserts owner membership runs with bypass RLS
alter function public.handle_new_garage_owner() owner to postgres;
