-- Add VIN and specification fields to vehicles
alter table public.vehicles
  add column if not exists vin text,
  add column if not exists model_year int,
  add column if not exists make text,
  add column if not exists model text,
  add column if not exists trim text;

-- Lightweight constraints for data hygiene
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'vehicles_vin_length'
      and conrelid = 'public.vehicles'::regclass
  ) then
    alter table public.vehicles
      add constraint vehicles_vin_length check (vin is null or char_length(vin) = 17);
  end if;
end
$$;
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'vehicles_model_year_range'
      and conrelid = 'public.vehicles'::regclass
  ) then
    alter table public.vehicles
      add constraint vehicles_model_year_range check (model_year is null or model_year between 1900 and 2100);
  end if;
end
$$;

-- Helpful indexes for filtering
create index if not exists vehicles_model_year_idx on public.vehicles(model_year);
create index if not exists vehicles_make_idx on public.vehicles(make);
create index if not exists vehicles_model_idx on public.vehicles(model);

-- Backfill model_year from legacy year column if it exists and model_year is null
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public' and table_name = 'vehicles' and column_name = 'year'
  ) then
    update public.vehicles
    set model_year = coalesce(model_year, nullif(year, 0))
    where model_year is null and year is not null;
  end if;
end
$$;

-- Ensure VIN uniqueness per user while allowing null VINs
create unique index if not exists vehicles_created_by_vin_uniq
  on public.vehicles (created_by, vin)
  where vin is not null;
