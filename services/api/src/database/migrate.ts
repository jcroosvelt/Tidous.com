import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

const dir = new URL('./migrations/', import.meta.url);

export async function migrate(databaseUrl: string, direction: 'up' | 'down' = 'up'): Promise<string[]> {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  const done: string[] = [];
  try {
    await client.query('SELECT pg_advisory_lock(727001)');
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const applied = new Set((await client.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    const names = (await readdir(dir)).filter((f) => f.endsWith('.up.sql')).map((f) => f.slice(0, -7)).sort();
    // « down » annule une seule migration : la dernière appliquée.
    const todo = direction === 'up' ? names.filter((n) => !applied.has(n)) : names.filter((n) => applied.has(n)).slice(-1);
    for (const name of todo) {
      await client.query('BEGIN');
      try {
        await client.query(await readFile(new URL(`${name}.${direction}.sql`, dir), 'utf8'));
        await client.query(direction === 'up' ? 'INSERT INTO schema_migrations (name) VALUES ($1)' : 'DELETE FROM schema_migrations WHERE name = $1', [name]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
      done.push(name);
    }
  } finally {
    await client.end();
  }
  return done;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL manquant');
  console.log(await migrate(url, process.argv[2] === 'down' ? 'down' : 'up'));
}
