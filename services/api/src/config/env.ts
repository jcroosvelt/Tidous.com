export interface Config {
  env: 'local' | 'test' | 'staging' | 'production';
  port: number;
  databaseUrl: string;
  /** Connexion directe pour le temps réel : une connexion passant par un répartiteur ne peut pas écouter. */
  realtimeDatabaseUrl: string;
  jwtSecret: string;
  /** Protège les tâches programmées ; absent, elles sont refusées. */
  cronSecret?: string;
  webOrigins: string[];
  trustedProxyHops: number;
  /** Nom de domaine des adresses de créateurs, une fois acheté et relié au site. */
  creatorDomain?: string;
  geoOverride?: string;
  /** Stockage local, réservé au développement et aux tests. */
  storageDir?: string;
  /** Serveur LiveKit ; absent, les appels et les directs sont désactivés. */
  livekit?: { url: string; key: string; secret: string };
  /** Active le paiement de test, sans argent réel. Refusé en production. */
  paymentSandboxSecret?: string;
  /** Modules de communication activés : rien par défaut. */
  modules: { video: boolean; live: boolean };
}

export const CONFIG = Symbol('CONFIG');

export function loadConfig(source: NodeJS.ProcessEnv = process.env): Config {
  const env = (source.APP_ENV ?? 'production') as Config['env'];
  if (!['local', 'test', 'staging', 'production'].includes(env)) throw new Error('APP_ENV invalide');
  // Variable réservée à Tidous : prioritaire sur celles qu'une intégration aurait remplies avec une autre base.
  const own = source.TIDOUS_DATABASE_URL?.trim() || undefined;
  const databaseUrl = own ?? source.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL manquant');
  if (!source.JWT_SECRET || source.JWT_SECRET.length < 32) throw new Error('JWT_SECRET : 32 caractères minimum');
  const hops = Number(source.TRUSTED_PROXY_HOPS ?? 0);
  if (!Number.isInteger(hops) || hops < 0) throw new Error('TRUSTED_PROXY_HOPS invalide');
  const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = source;
  const livekit = url && key && secret ? { url, key, secret } : undefined;
  if (livekit && env === 'production' && !livekit.url.startsWith('wss://')) throw new Error('LIVEKIT_URL doit commencer par wss://');
  const wanted = new Set((source.COMMUNICATION_MODULES ?? '').split(',').map((m) => m.trim()));
  const sandbox = source.PAYMENT_SANDBOX_SECRET || undefined;
  if (sandbox && env === 'production') throw new Error('PAYMENT_SANDBOX_SECRET est interdit en production');
  if (sandbox && sandbox.length < 32) throw new Error('PAYMENT_SANDBOX_SECRET : 32 caractères minimum');
  return {
    env,
    paymentSandboxSecret: sandbox,
    livekit,
    modules: { video: Boolean(livekit) && wanted.has('video'), live: Boolean(livekit) && wanted.has('live') },
    port: Number(source.PORT ?? 3000),
    databaseUrl,
    // DATABASE_URL_UNPOOLED est la connexion directe fournie par l'intégration Neon de Vercel.
    // Le temps réel a besoin d'une connexion directe : un hôte Neon « -pooler » ne peut pas écouter.
    realtimeDatabaseUrl: own ? own.replace(/-pooler(?=\.)/, '') : source.REALTIME_DATABASE_URL || source.DATABASE_URL_UNPOOLED || databaseUrl,
    cronSecret: source.CRON_SECRET || undefined,
    jwtSecret: source.JWT_SECRET,
    // Une origine n'a ni chemin ni barre finale : on tolère l'adresse copiée depuis le navigateur.
    webOrigins: (source.WEB_ORIGINS ?? '').split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean),
    trustedProxyHops: hops,
    creatorDomain: source.CREATOR_DOMAIN?.trim().toLowerCase() || undefined,
    storageDir: env === 'local' || env === 'test' ? source.STORAGE_DIR || undefined : undefined,
    geoOverride: env === 'local' || env === 'test' ? source.GEO_OVERRIDE || undefined : undefined,
  };
}
