#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Client } = pg;

function parseBool(v) {
  if (typeof v === 'boolean') return v;
  if (!v) return false;
  const s = String(v).toLowerCase();
  return s === '1' || s === 'true' || s === 'yes' || s === 'on';
}

async function main() {
  const dbUrl = process.env.DB_URL;
  if (!dbUrl) {
    console.error('Missing DB_URL env');
    process.exit(1);
  }
  const useSsl = parseBool(process.env.DB_SSL || 'false');

  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  const migrationPath = path.resolve(__dirname, '../supabase/migrations/202508301415__align_helpers.sql');

  const sql = await fs.readFile(migrationPath, 'utf8');

  const client = new Client({ connectionString: dbUrl, ssl: useSsl ? { rejectUnauthorized: false } : undefined });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');
    console.log('Applied hotfix: aligned garages/vehicles to helper-based policies.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Failed applying hotfix:', err?.message || err);
    if (err && err.position) {
      const pos = Number(err.position);
      const contextRadius = 120;
      const start = Math.max(0, pos - contextRadius);
      const end = Math.min(sql.length, pos + contextRadius);
      const snippet = sql.slice(start, end);
      console.error('Error position:', pos);
      console.error('Nearby SQL snippet:\n' + snippet);
    }
    if (err) {
      console.error({
        severity: err.severity,
        code: err.code,
        position: err.position,
        where: err.where,
        routine: err.routine,
        schema: err.schema,
        table: err.table,
        column: err.column,
        dataType: err.dataType,
        constraint: err.constraint,
      });
    }
    process.exit(1);
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
