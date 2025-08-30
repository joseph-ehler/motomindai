-- Enable needed extensions
create extension if not exists "pgcrypto";
create extension if not exists "citext";

-- Roles
do $$ begin
  if not exists (select 1 from pg_type where typname = 'member_role') then
    create type public.member_role as enum ('owner', 'manager', 'viewer');
  end if;
end $$;

-- Tables
create table if not exists public.garages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) >= 1),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.garage_members (
  garage_id uuid not null references public.garages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null,
  invited_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (garage_id, user_id)
);

create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null references public.garages(id) on delete cascade,
  make text not null,
  model text not null,
  year int not null check (year between 1900 and extract(year from now())::int + 1),
  vin text unique,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_contexts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active_garage_id uuid references public.garages(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.action_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  garage_id uuid references public.garages(id) on delete cascade,
  subject_type text not null check (subject_type in ('vehicle')),
  subject_id uuid,
  action text not null check (action in ('delete_vehicle')),
  code_hash text not null,
  expires_at timestamptz not null default (now() + interval '15 minutes'),
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.garage_invites (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null references public.garages(id) on delete cascade,
  email citext not null,
  role public.member_role not null default 'viewer',
  token_hash text not null,
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_by uuid references auth.users(id),
  accepted_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_garage_invites_garage_email on public.garage_invites (garage_id, email);

-- Trigger: auto-membership owner on garage creation
create or replace function public.handle_new_garage_owner()
returns trigger
language plpgsql
security definer
as $$
begin
  insert into public.garage_members (garage_id, user_id, role, invited_by)
  values (new.id, auth.uid(), 'owner', auth.uid());
  return new;
end $$;

drop trigger if exists trg_new_garage_owner on public.garages;
create trigger trg_new_garage_owner
after insert on public.garages
for each row execute function public.handle_new_garage_owner();

-- RLS
alter table public.garages enable row level security;
alter table public.garage_members enable row level security;
alter table public.vehicles enable row level security;
alter table public.user_contexts enable row level security;
alter table public.action_tokens enable row level security;
alter table public.garage_invites enable row level security;

-- Helper predicate: membership
-- Use EXISTS with garage_members inside policies.

-- Garages policies
create policy "garages_select_members"
on public.garages
for select
to authenticated
using (exists (select 1 from public.garage_members gm where gm.garage_id = id and gm.user_id = auth.uid()));

create policy "garages_insert_by_self"
on public.garages
for insert
to authenticated
with check (created_by = auth.uid());

create policy "garages_update_owner_manager"
on public.garages
for update
to authenticated
using (exists (select 1 from public.garage_members gm where gm.garage_id = id and gm.user_id = auth.uid() and gm.role in ('owner','manager')))
with check (true);

create policy "garages_delete_owner"
on public.garages
for delete
to authenticated
using (exists (select 1 from public.garage_members gm where gm.garage_id = id and gm.user_id = auth.uid() and gm.role = 'owner'));

-- Garage members policies
create policy "members_select_visible_to_members"
on public.garage_members
for select
to authenticated
using (exists (select 1 from public.garage_members gm2 where gm2.garage_id = garage_members.garage_id and gm2.user_id = auth.uid()));

create policy "members_insert_owner_manager"
on public.garage_members
for insert
to authenticated
with check (exists (select 1 from public.garage_members gm where gm.garage_id = garage_members.garage_id and gm.user_id = auth.uid() and gm.role in ('owner','manager')));

create policy "members_update_owner_only"
on public.garage_members
for update
to authenticated
using (exists (select 1 from public.garage_members gm where gm.garage_id = garage_members.garage_id and gm.user_id = auth.uid() and gm.role = 'owner'))
with check (true);

create policy "members_delete_owner_or_self"
on public.garage_members
for delete
to authenticated
using (
  -- owner can remove anyone
  exists (select 1 from public.garage_members gm where gm.garage_id = garage_members.garage_id and gm.user_id = auth.uid() and gm.role = 'owner')
  -- or a user can remove themselves
  or user_id = auth.uid()
);

-- Vehicles policies
create policy "vehicles_select_members"
on public.vehicles
for select
to authenticated
using (exists (select 1 from public.garage_members gm where gm.garage_id = vehicles.garage_id and gm.user_id = auth.uid()));

create policy "vehicles_insert_owner_manager"
on public.vehicles
for insert
to authenticated
with check (exists (select 1 from public.garage_members gm where gm.garage_id = vehicles.garage_id and gm.user_id = auth.uid() and gm.role in ('owner','manager')));

create policy "vehicles_update_owner_manager"
on public.vehicles
for update
to authenticated
using (exists (select 1 from public.garage_members gm where gm.garage_id = vehicles.garage_id and gm.user_id = auth.uid() and gm.role in ('owner','manager')))
with check (true);

create policy "vehicles_delete_owner_manager"
on public.vehicles
for delete
to authenticated
using (exists (select 1 from public.garage_members gm where gm.garage_id = vehicles.garage_id and gm.user_id = auth.uid() and gm.role in ('owner','manager')));

-- User contexts (self only)
create policy "contexts_self_rw"
on public.user_contexts
for all
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

-- Action tokens (self only; server can use service role)
create policy "action_tokens_self_rw"
on public.action_tokens
for all
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

-- Invites (owners/managers can read/create; accept handled by Edge Function using service_role which bypasses RLS)
create policy "invites_select_members"
on public.garage_invites
for select
to authenticated
using (exists (select 1 from public.garage_members gm where gm.garage_id = garage_invites.garage_id and gm.user_id = auth.uid() and gm.role in ('owner','manager')));

create policy "invites_insert_owner_manager"
on public.garage_invites
for insert
to authenticated
with check (exists (select 1 from public.garage_members gm where gm.garage_id = garage_invites.garage_id and gm.user_id = auth.uid() and gm.role in ('owner','manager')));
