export interface Config {
  env: 'local' | 'test' | 'staging' | 'production';
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  webOrigins: string[];
  trustedProxyHops: number;
  geoOverride?: string;
  /** Stockage local, réservé au développement et aux tests. */
  storageDir?: string;
}

export const CONFIG = Symbol('CONFIG');

export function loadConfig(source: NodeJS.ProcessEnv = process.env): Config {
  const env = (source.APP_ENV ?? 'production') as Config['env'];
  if (!['local', 'test', 'staging', 'production'].includes(env)) throw new Error('APP_ENV invalide');
  if (!source.DATABASE_URL) throw new Error('DATABASE_URL manquant');
  if (!source.JWT_SECRET || source.JWT_SECRET.length < 32) throw new Error('JWT_SECRET : 32 caractères minimum');
  const hops = Number(source.TRUSTED_PROXY_HOPS ?? 0);
  if (!Number.isInteger(hops) || hops < 0) throw new Error('TRUSTED_PROXY_HOPS invalide');
  return {
    env,
    port: Number(source.PORT ?? 3000),
    databaseUrl: source.DATABASE_URL,
    jwtSecret: source.JWT_SECRET,
    webOrigins: (source.WEB_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean),
    trustedProxyHops: hops,
    storageDir: env === 'local' || env === 'test' ? source.STORAGE_DIR || undefined : undefined,
    geoOverride: env === 'local' || env === 'test' ? source.GEO_OVERRIDE || undefined : undefined,
  };
}
