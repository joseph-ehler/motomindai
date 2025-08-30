import { Client } from 'pg';

function env(name, def) { return process.env[name] ?? def; }
const DB_URL = env('DB_URL');
const DB_SSL = String(env('DB_SSL', 'false')).toLowerCase() === 'true';

if (!DB_URL) { console.error('DB_URL is required'); process.exit(1); }

const client = new Client({
  connectionString: DB_URL,
  ssl: DB_SSL ? { rejectUnauthorized: false } : undefined,
});

async function main() {
  await client.connect();
  const res = await client.query(`
    select schemaname, tablename, policyname, cmd, roles, qual as using, with_check
    from pg_policies
    where schemaname = 'public'
      and tablename in ('garage_members','garages','vehicles')
    order by tablename, policyname;
  `);
  console.log(JSON.stringify(res.rows, null, 2));
  await client.end();
}

main().catch(async (e) => { console.error(e); try { await client.end(); } catch {} process.exit(1); });
