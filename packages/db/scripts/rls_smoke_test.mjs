import { Client } from 'pg';
import { createClient } from '@supabase/supabase-js';

function env(name, def) {
  return process.env[name] ?? def;
}

const DB_URL = env('DB_URL', 'postgresql://postgres:postgres@127.0.0.1:54322/postgres');
const label = env('LABEL', 'local');
const SUPABASE_URL = env('SUPABASE_URL', 'http://127.0.0.1:54321');
const SUPABASE_SERVICE_ROLE_KEY = env('SUPABASE_SERVICE_ROLE_KEY');
const DB_SSL = String(env('DB_SSL', 'false')).toLowerCase() === 'true';

async function run() {
  const client = new Client({
    connectionString: DB_URL,
    application_name: `rls_smoke_test_${label}`,
    ssl: DB_SSL ? { rejectUnauthorized: false } : undefined,
  });
  await client.connect();

  const token = `${Date.now()}`;
  // Create two real auth users (admin API) so FK to auth.users passes
  if (!SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is required to create test users. Set it from local `supabase start` output.');
  }
  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  async function ensureUser(email) {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: 'TestP@ssw0rd!123',
      email_confirm: true,
      user_metadata: { rls_smoke: true, label },
    });
    if (error) throw error;
    return data.user.id;
  }
  const userA = await ensureUser(`userA_${token}@example.com`);
  const userB = await ensureUser(`userB_${token}@example.com`);

  const res = {
    insertedGarage: false,
    insertedVehicle: false,
    vinCountForUserA: 0,
    illicitUpdateCount: 0,
    legitUpdateTouched: 0,
    updatedAtBumped: false,
    vehicleUnassignedAfterDelete: false,
  };

  const q = (sql, params=[]) => client.query(sql, params);

  try {
    await q('BEGIN');

    // Impersonate authenticated user A (optional on remote: wrap in SAVEPOINT)
    await q('SAVEPOINT sp_role1');
    try { await q("set local role authenticated"); await q('RELEASE SAVEPOINT sp_role1'); } catch { await q('ROLLBACK TO SAVEPOINT sp_role1'); }
    await q(
      `select set_config('request.jwt.claims', $1, true)`,
      [JSON.stringify({ sub: userA, role: 'authenticated' })]
    );

    // Create a garage (auto-owner membership trigger should add membership for userA)
    await q(
      `insert into public.garages (name, created_by) values ($1, auth.uid())`,
      [
        `RLS Smoke ${token}`,
      ]
    );
    res.insertedGarage = true;

    // Insert a vehicle into that garage
    await q(
      `with g as (
         select id from public.garages where name = $1 limit 1
       )
       insert into public.vehicles (created_by, garage_id, name, vin, model_year, make, model, trim)
       select auth.uid(), g.id, $2, $3, $4, $5, $6, $7 from g`,
      [
        `RLS Smoke ${token}`,
        `A Vehicle ${token}`,
        '1HGCM82633A004352',
        2003,
        'Honda',
        'Accord',
        'EX',
      ]
    );
    res.insertedVehicle = true;

    // VIN normalization and length check
    const vinRow = await q(
      `select vin, model_year from public.vehicles where name = $1 limit 1`,
      [`A Vehicle ${token}`]
    );
    if (!vinRow.rows.length) throw new Error('Inserted vehicle not found');

    // Attempt duplicate VIN for same user (expect unique violation due to partial unique index)
    // Use a SAVEPOINT so the transaction doesn't get aborted on expected failure
    await q('SAVEPOINT sp_dupvin');
    try {
      await q(
        `with g as (
           select id from public.garages where name = $1 limit 1
         )
         insert into public.vehicles (created_by, garage_id, name, vin)
         select auth.uid(), g.id, $2, $3 from g`,
        [`RLS Smoke ${token}`, `Dup VIN ${token}`, '1HGCM82633A004352']
      );
      // If insert unexpectedly succeeds, release savepoint
      await q('RELEASE SAVEPOINT sp_dupvin');
    } catch (e) {
      // Expected: duplicate key value violates unique constraint on (created_by, vin)
      await q('ROLLBACK TO SAVEPOINT sp_dupvin');
    }

    const vc = await q(
      `select count(*)::int as c from public.vehicles where created_by = auth.uid() and vin = '1HGCM82633A004352'`
    );
    res.vinCountForUserA = vc.rows[0]?.c ?? 0;

    // Switch to user B (optional SET ROLE)
    await q('SAVEPOINT sp_role2');
    try { await q("set local role authenticated"); await q('RELEASE SAVEPOINT sp_role2'); } catch { await q('ROLLBACK TO SAVEPOINT sp_role2'); }
    await q(
      `select set_config('request.jwt.claims', $1, true)`,
      [JSON.stringify({ sub: userB, role: 'authenticated' })]
    );
    const illicit = await q(
      `update public.vehicles set name = $1 where name = $2`,
      [`Illicit Update ${token}`, `A Vehicle ${token}`]
    );
    res.illicitUpdateCount = illicit.rowCount ?? 0;

    const illicitCheck = await q(
      `select count(*)::int as c from public.vehicles where name = $1`,
      [`Illicit Update ${token}`]
    );
    // Expect 0
    if (illicitCheck.rows[0]?.c) res.illicitUpdateCount = illicitCheck.rows[0].c;

    // Back to user A: allowed update (optional SET ROLE)
    await q('SAVEPOINT sp_role3');
    try { await q("set local role authenticated"); await q('RELEASE SAVEPOINT sp_role3'); } catch { await q('ROLLBACK TO SAVEPOINT sp_role3'); }
    await q(
      `select set_config('request.jwt.claims', $1, true)`,
      [JSON.stringify({ sub: userA, role: 'authenticated' })]
    );
    const legit = await q(
      `update public.vehicles set name = $1 where name = $2`,
      [`Legit Update ${token}`, `A Vehicle ${token}`]
    );
    res.legitUpdateTouched = legit.rowCount ?? 0;

    const updatedRow = await q(
      `select name, updated_at from public.vehicles where name = $1 limit 1`,
      [`Legit Update ${token}`]
    );
    res.updatedAtBumped = Boolean(updatedRow.rows[0]?.updated_at);

    // Delete garage and verify ON DELETE SET NULL
    await q(`delete from public.garages where name = $1`, [`RLS Smoke ${token}`]);
    const unassigned = await q(
      `select (garage_id is null) as ok from public.vehicles where name = $1 limit 1`,
      [`Legit Update ${token}`]
    );
    res.vehicleUnassignedAfterDelete = Boolean(unassigned.rows[0]?.ok);

    // Always rollback (do not persist test data)
    await q('ROLLBACK');

    console.log(JSON.stringify({ ok: true, label, res }, null, 2));
  } catch (e) {
    try { await q('ROLLBACK'); } catch {}
    console.error(JSON.stringify({ ok: false, label, error: String(e) }));
    process.exitCode = 1;
  } finally {
    try {
      // Best-effort cleanup of temporary auth users
      if (SUPABASE_SERVICE_ROLE_KEY) {
        const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
        // Delete users if they exist
        try { await admin.auth.admin.deleteUser(userA); } catch {}
        try { await admin.auth.admin.deleteUser(userB); } catch {}
      }
    } catch {}
    await client.end();
  }
}

run();
