-- Membership + RLS + triggers + constraints + indexes hardening

-- 1) Member role enum
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'member_role') THEN
    CREATE TYPE public.member_role AS ENUM ('owner','manager','viewer');
  END IF;
END $$;

-- 2) Garage members table (collaboration)
CREATE TABLE IF NOT EXISTS public.garage_members (
  garage_id uuid NOT NULL REFERENCES public.garages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.member_role NOT NULL,
  invited_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (garage_id, user_id)
);

ALTER TABLE public.garage_members ENABLE ROW LEVEL SECURITY;

-- 3) Garage members policies
DROP POLICY IF EXISTS "members_select_visible_to_members" ON public.garage_members;
CREATE POLICY "members_select_visible_to_members"
ON public.garage_members
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.garage_members gm2
    WHERE gm2.garage_id = garage_members.garage_id
      AND gm2.user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "members_insert_owner_manager" ON public.garage_members;
CREATE POLICY "members_insert_owner_manager"
ON public.garage_members
FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.garage_members gm
    WHERE gm.garage_id = garage_members.garage_id
      AND gm.user_id = auth.uid()
      AND gm.role IN ('owner','manager')
  )
);

DROP POLICY IF EXISTS "members_update_owner_only" ON public.garage_members;
CREATE POLICY "members_update_owner_only"
ON public.garage_members
FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.garage_members gm
    WHERE gm.garage_id = garage_members.garage_id
      AND gm.user_id = auth.uid()
      AND gm.role = 'owner'
  )
);

DROP POLICY IF EXISTS "members_delete_owner_or_self" ON public.garage_members;
CREATE POLICY "members_delete_owner_or_self"
ON public.garage_members
FOR DELETE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.garage_members gm
    WHERE gm.garage_id = garage_members.garage_id
      AND gm.user_id = auth.uid()
      AND gm.role = 'owner'
  )
  OR user_id = auth.uid()
);

-- 4) Auto-owner on new garage + backfill
CREATE OR REPLACE FUNCTION public.handle_new_garage_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.garage_members (garage_id, user_id, role, invited_by)
  VALUES (NEW.id, auth.uid(), 'owner', auth.uid())
  ON CONFLICT (garage_id, user_id) DO NOTHING;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_new_garage_owner ON public.garages;
CREATE TRIGGER trg_new_garage_owner
AFTER INSERT ON public.garages
FOR EACH ROW EXECUTE FUNCTION public.handle_new_garage_owner();

-- Backfill owner membership for existing garages
INSERT INTO public.garage_members (garage_id, user_id, role, invited_by)
SELECT g.id, g.created_by, 'owner', g.created_by
FROM public.garages g
WHERE NOT EXISTS (
  SELECT 1 FROM public.garage_members gm
  WHERE gm.garage_id = g.id AND gm.user_id = g.created_by
)
ON CONFLICT DO NOTHING;

-- 5) Vehicles: FK behavior + nullable garage_id (to allow unassigned)
ALTER TABLE public.vehicles DROP CONSTRAINT IF EXISTS vehicles_garage_id_fkey;
ALTER TABLE public.vehicles
  ADD CONSTRAINT vehicles_garage_id_fkey
  FOREIGN KEY (garage_id) REFERENCES public.garages(id)
  ON DELETE SET NULL;

-- make sure garage_id can be NULL (idempotent; does nothing if already nullable)
ALTER TABLE public.vehicles ALTER COLUMN garage_id DROP NOT NULL;
-- align columns with current schema
ALTER TABLE public.vehicles ALTER COLUMN make DROP NOT NULL;
ALTER TABLE public.vehicles ALTER COLUMN model DROP NOT NULL;
ALTER TABLE public.vehicles DROP COLUMN IF EXISTS year;
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS model_year int;
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS trim text;

-- 6) Maintain updated_at automatically
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS set_updated_at_vehicles ON public.vehicles;
CREATE TRIGGER set_updated_at_vehicles
BEFORE UPDATE ON public.vehicles
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_garages ON public.garages;
CREATE TRIGGER set_updated_at_garages
BEFORE UPDATE ON public.garages
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7) Normalize VIN and text fields
CREATE OR REPLACE FUNCTION public.normalize_vehicle_fields()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.vin   IS NOT NULL THEN NEW.vin   = upper(btrim(NEW.vin));   END IF;
  IF NEW.make  IS NOT NULL THEN NEW.make  = btrim(NEW.make);         END IF;
  IF NEW.model IS NOT NULL THEN NEW.model = btrim(NEW.model);        END IF;
  IF NEW.trim  IS NOT NULL THEN NEW.trim  = btrim(NEW.trim);         END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS normalize_vehicle_fields_biu ON public.vehicles;
CREATE TRIGGER normalize_vehicle_fields_biu
BEFORE INSERT OR UPDATE ON public.vehicles
FOR EACH ROW EXECUTE FUNCTION public.normalize_vehicle_fields();

-- 8) VIN constraints: length + legal chars (no I,O,Q)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'vehicles_vin_length'
      AND conrelid = 'public.vehicles'::regclass
  ) THEN
    ALTER TABLE public.vehicles
      ADD CONSTRAINT vehicles_vin_length CHECK (vin IS NULL OR char_length(vin) = 17);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'vehicles_vin_chars'
      AND conrelid = 'public.vehicles'::regclass
  ) THEN
    ALTER TABLE public.vehicles
      ADD CONSTRAINT vehicles_vin_chars CHECK (vin IS NULL OR vin ~ '^[A-HJ-NPR-Z0-9]{17}$');
  END IF;
END $$;

-- model_year range hygiene
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'vehicles_model_year_range'
      AND conrelid = 'public.vehicles'::regclass
  ) THEN
    ALTER TABLE public.vehicles
      ADD CONSTRAINT vehicles_model_year_range CHECK (model_year IS NULL OR model_year BETWEEN 1900 AND 2100);
  END IF;
END $$;

-- 9) VIN uniqueness per user; drop legacy global unique if present
ALTER TABLE public.vehicles DROP CONSTRAINT IF EXISTS vehicles_vin_key;
CREATE UNIQUE INDEX IF NOT EXISTS vehicles_created_by_vin_uniq
  ON public.vehicles (created_by, vin)
  WHERE vin IS NOT NULL;

-- 10) Query indexes
CREATE INDEX IF NOT EXISTS vehicles_created_by_idx ON public.vehicles(created_by);
CREATE INDEX IF NOT EXISTS vehicles_garage_id_idx ON public.vehicles(garage_id);
CREATE INDEX IF NOT EXISTS vehicles_created_at_idx ON public.vehicles(created_at DESC);
CREATE INDEX IF NOT EXISTS vehicles_garage_created_at_idx ON public.vehicles(garage_id, created_at DESC);

-- 11) Optional UX: unique name per garage (case-insensitive)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'vehicles_name_nonempty'
      AND conrelid = 'public.vehicles'::regclass
  ) THEN
    ALTER TABLE public.vehicles
      ADD CONSTRAINT vehicles_name_nonempty CHECK (name IS NULL OR length(btrim(name)) >= 1);
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS vehicles_garage_name_uniq
  ON public.vehicles (garage_id, lower(name))
  WHERE garage_id IS NOT NULL AND name IS NOT NULL;

-- 12) Store raw vPIC decode (if not already present)
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS vpic_raw jsonb;

-- 13) Vehicles RLS: unassigned CRUD for creator
DROP POLICY IF EXISTS "vehicles_select_creator_unassigned" ON public.vehicles;
CREATE POLICY "vehicles_select_creator_unassigned"
ON public.vehicles
FOR SELECT TO authenticated
USING (garage_id IS NULL AND created_by = auth.uid());

DROP POLICY IF EXISTS "vehicles_insert_creator_unassigned" ON public.vehicles;
CREATE POLICY "vehicles_insert_creator_unassigned"
ON public.vehicles
FOR INSERT TO authenticated
WITH CHECK (garage_id IS NULL AND created_by = auth.uid());

DROP POLICY IF EXISTS "vehicles_delete_creator_unassigned" ON public.vehicles;
CREATE POLICY "vehicles_delete_creator_unassigned"
ON public.vehicles
FOR DELETE TO authenticated
USING (garage_id IS NULL AND created_by = auth.uid());

-- 14) Vehicles RLS: update guard for target membership
DROP POLICY IF EXISTS "vehicles_update_owner_manager" ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_update_visible_with_target_check" ON public.vehicles;
CREATE POLICY "vehicles_update_visible_with_target_check"
ON public.vehicles
FOR UPDATE TO authenticated
USING (
  (vehicles.garage_id IS NULL AND vehicles.created_by = auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.garage_members gm
    WHERE gm.garage_id = vehicles.garage_id
      AND gm.user_id = auth.uid()
      AND gm.role IN ('owner','manager')
  )
)
WITH CHECK (
  (vehicles.garage_id IS NULL AND vehicles.created_by = auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.garage_members gm
    WHERE gm.garage_id = vehicles.garage_id
      AND gm.user_id = auth.uid()
      AND gm.role IN ('owner','manager')
  )
);
