import { Client } from 'pg';

function env(name, def) { return process.env[name] ?? def; }
const DB_URL = env('DB_URL');
const DB_SSL = String(env('DB_SSL', 'false')).toLowerCase() === 'true';

if (!DB_URL) { console.error('DB_URL is required'); process.exit(1); }

const client = new Client({
  connectionString: DB_URL,
  ssl: DB_SSL ? { rejectUnauthorized: false } : undefined,
});

const SQL = `
BEGIN;
-- Simplify garage_members RLS to avoid recursion/cycles
alter table public.garage_members enable row level security;

-- Drop previous policies (old names and new names if exist)
DROP POLICY IF EXISTS "members_select_visible_to_members" ON public.garage_members;
DROP POLICY IF EXISTS "members_insert_owner_manager" ON public.garage_members;
DROP POLICY IF EXISTS "members_insert_owner_only" ON public.garage_members;
DROP POLICY IF EXISTS "members_update_owner_only" ON public.garage_members;
DROP POLICY IF EXISTS "members_delete_owner_or_self" ON public.garage_members;
DROP POLICY IF EXISTS "gm_select_self" ON public.garage_members;
DROP POLICY IF EXISTS "gm_delete_self" ON public.garage_members;

-- Recreate minimal, non-recursive policies
CREATE POLICY "gm_select_self"
ON public.garage_members
FOR SELECT TO authenticated
USING (garage_members.user_id = auth.uid());

CREATE POLICY "gm_delete_self"
ON public.garage_members
FOR DELETE TO authenticated
USING (garage_members.user_id = auth.uid());

COMMIT;
`;

async function main() {
  await client.connect();
  await client.query(SQL);
  console.log('Applied hotfix: simplified garage_members policies.');
  await client.end();
}

main().catch(async (e) => { console.error(e); try { await client.end(); } catch {} process.exit(1); });
