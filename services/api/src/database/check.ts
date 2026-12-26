import pg from 'pg';

/**
 * Refuse de démarrer sur une base qui n'est pas celle de Tidous : une adresse
 * copiée d'un autre projet ne doit jamais être lue ni modifiée.
 */
export async function assertTidousDatabase(url: string) {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10_000 });
  await client.connect();
  try {
    const found = await client.query("SELECT 1 FROM schema_migrations WHERE name = '0001_identity'").catch((error: Error & { code?: string }) => {
      // Table ou colonne absente : c'est une autre base. Le reste (panne, droits) remonte tel quel.
      if (error.code === '42P01' || error.code === '42703') return { rowCount: 0 };
      throw error;
    });
    if (!found.rowCount) throw new Error("DATABASE_URL : cette base n'est pas celle de Tidous (ou ses tables ne sont pas installées).");
  } finally {
    await client.end();
  }
}
