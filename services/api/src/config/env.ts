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
  /** Bunny Stream (vidéos) ; absent, les vidéos ne partent que sur le stockage local. */
  bunnyStream?: { apiUrl: string; libraryId: string; apiKey: string; cdnHost: string; tokenKey: string };
  /** Bunny Storage (photos et pièces d'identité) : une zone sans diffusion publique. */
  bunnyStorage?: { url: string; zone: string; password: string };
  /** Clé du compte Bunny : le serveur en tire et règle tout ce qui n'est pas donné ci-dessus. */
  bunnyAccount?: { apiUrl: string; streamUrl: string; storageUrl?: string; apiKey: string; libraryId?: string; webhookUrl?: string };
  /** Résultat du réglage automatique, sans secret ; montré par /health. */
  bunnyStatus?: string;
  /** Connexion Google : l'identifiant client est public, aucun secret n'est nécessaire. */
  google?: { clientId: string; certsUrl: string };
  /** Serveur LiveKit ; absent, les appels et les directs sont désactivés. */
  livekit?: { url: string; key: string; secret: string };
  /** Notifications sur téléphone (Firebase) ; absent, rien n'est envoyé. */
  firebase?: { projectId: string; clientEmail: string; privateKey: string; tokenUrl: string; apiUrl: string };
  /** MonCash, NatCash et carte par Pay'm (PlopPlop). */
  plopplop?: { clientId: string; apiUrl: string; card: boolean };
  apkCertSha256: string;
  releases: { repo: string; token?: string; apiUrl: string; uploadUrl: string };
  /** Active le paiement de test, sans argent réel. Refusé en production. */
  paymentSandboxSecret?: string;
  /** Modules de communication activés : rien par défaut. */
  modules: { video: boolean; live: boolean };
}

export const CONFIG = Symbol('CONFIG');

/** Des réglages qui vont ensemble : tous, ou aucun. Un oubli est signalé, sans afficher de valeur. */
function group(source: NodeJS.ProcessEnv, names: string[]): string[] | undefined {
  const values = names.map((name) => source[name]?.trim() ?? '');
  if (values.every(Boolean)) return values;
  if (values.some(Boolean)) console.warn(`Configuration incomplète, ignorée : il manque ${names.filter((_, i) => !values[i]).join(', ')}`);
}

/** Le fichier de compte de service de Firebase, collé tel quel. Illisible, il est ignoré sans arrêter le serveur. */
function serviceAccount(value: string | undefined) {
  if (!value?.trim()) return;
  try {
    const { project_id, client_email, private_key } = JSON.parse(value) as Record<string, unknown>;
    if (typeof project_id === 'string' && typeof client_email === 'string' && typeof private_key === 'string') return { projectId: project_id, clientEmail: client_email, privateKey: private_key };
  } catch {
    // Même message : le contenu est secret, il n'est pas répété.
  }
  console.warn('FIREBASE_SERVICE_ACCOUNT illisible, ignoré : coller le fichier JSON entier');
}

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
  const local = env === 'local' || env === 'test';
  // Les adresses de Bunny ne se remplacent que pour les tests, par un faux serveur.
  const accountKey = source.BUNNY_API_KEY?.trim() || undefined;
  // La clé du compte suffit : des réglages partiels de Stream ne sont alors pas un oubli.
  const partial = accountKey && !source.BUNNY_STREAM_API_KEY;
  const stream = partial ? undefined : group(source, ['BUNNY_STREAM_LIBRARY_ID', 'BUNNY_STREAM_API_KEY', 'BUNNY_STREAM_CDN_HOSTNAME', 'BUNNY_STREAM_TOKEN_KEY']);
  const storage = group(source, ['BUNNY_STORAGE_ZONE', 'BUNNY_STORAGE_PASSWORD']);
  const storageHost = source.BUNNY_STORAGE_HOSTNAME?.trim() || 'storage.bunnycdn.com';
  if (!/^([a-z]{2,3}\.)?storage\.bunnycdn\.com$/.test(storageHost)) throw new Error('BUNNY_STORAGE_HOSTNAME invalide');
  // Bunny prévient cette adresse quand une vidéo est prête ; Vercel donne le nom public du projet.
  const publicHost = source.VERCEL_ENV === 'preview' ? undefined : source.VERCEL_PROJECT_PRODUCTION_URL?.trim() || undefined;
  const merchant = source.PLOPPLOP_CLIENT_ID?.trim() || undefined;
  const googleId = source.GOOGLE_CLIENT_ID?.trim() || undefined;
  // Les adresses de Google ne se remplacent que pour les tests, par un faux serveur.
  const account = serviceAccount(source.FIREBASE_SERVICE_ACCOUNT);
  return {
    env,
    firebase: account && {
      ...account,
      tokenUrl: (local && source.FIREBASE_TOKEN_URL) || 'https://oauth2.googleapis.com/token',
      apiUrl: (local && source.FIREBASE_API_URL) || 'https://fcm.googleapis.com',
    },
    google: googleId ? { clientId: googleId, certsUrl: (local && source.GOOGLE_CERTS_URL) || 'https://www.googleapis.com/oauth2/v3/certs' } : undefined,
    bunnyAccount: accountKey ? {
      apiUrl: (local && source.BUNNY_ACCOUNT_API_URL) || 'https://api.bunny.net',
      streamUrl: (local && source.BUNNY_STREAM_API_URL) || 'https://video.bunnycdn.com',
      storageUrl: (local && source.BUNNY_STORAGE_URL) || undefined,
      apiKey: accountKey,
      libraryId: source.BUNNY_STREAM_LIBRARY_ID?.trim() || undefined,
      webhookUrl: publicHost && `https://${publicHost}/v1/webhooks/bunny`,
    } : undefined,
    bunnyStream: stream && {
      apiUrl: (local && source.BUNNY_STREAM_API_URL) || 'https://video.bunnycdn.com',
      libraryId: stream[0]!,
      apiKey: stream[1]!,
      // On tolère l'adresse copiée avec « https:// » ou une barre finale.
      cdnHost: stream[2]!.replace(/^https?:\/\//, '').replace(/\/+$/, ''),
      tokenKey: stream[3]!,
    },
    bunnyStorage: storage && { url: (local && source.BUNNY_STORAGE_URL) || `https://${storageHost}`, zone: storage[0]!, password: storage[1]! },
    paymentSandboxSecret: sandbox,
    // Empreinte publique de la clé qui signe l'APK de Tidous (la même que dans assetlinks.json).
    apkCertSha256: (local && source.APK_CERT_SHA256) || '58e4a9102b65d35011337480df2863bc2d758f62c0d933cf0156dff017a385e0',
    // Les versions de l'application sont des « Releases » GitHub ; sans jeton, rien ne peut être publié.
    releases: {
      repo: source.GITHUB_RELEASES_REPO || 'jcroosvelt/tidous.com',
      token: source.GITHUB_RELEASES_TOKEN || undefined,
      apiUrl: (local && source.GITHUB_API_URL) || 'https://api.github.com',
      uploadUrl: (local && source.GITHUB_API_URL) || 'https://uploads.github.com',
    },
    plopplop: merchant ? { clientId: merchant, apiUrl: (local && source.PLOPPLOP_API_URL) || 'https://plopplop.solutionip.app', card: source.PLOPPLOP_CARD === 'active' } : undefined,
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
    storageDir: local ? source.STORAGE_DIR || undefined : undefined,
    geoOverride: local ? source.GEO_OVERRIDE || undefined : undefined,
  };
}
