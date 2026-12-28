import { createRemoteJWKSet, jwtVerify } from 'jose';
import { Problem } from '../../common/problem.js';
import type { Config } from '../../config/env.js';

export interface GoogleUser { subject: string; email: string }

const keys = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

/**
 * Vérifie le jeton d'identité signé par Google : signature, destinataire, durée et adresse confirmée.
 * `maxAge` sert à redemander une preuve récente avant un changement de mot de passe ou une suppression.
 */
export async function verifyGoogle(config: Config, credential: string, maxAge?: string): Promise<GoogleUser> {
  if (!config.google) throw new Problem(503, 'google_not_configured', "La connexion Google n'est pas encore activée.");
  const { clientId, certsUrl } = config.google;
  let jwks = keys.get(certsUrl);
  if (!jwks) keys.set(certsUrl, (jwks = createRemoteJWKSet(new URL(certsUrl))));
  try {
    const { payload } = await jwtVerify(credential, jwks, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: clientId, algorithms: ['RS256'], requiredClaims: ['sub', 'exp', 'iat'], maxTokenAge: maxAge,
    });
    if (payload.email_verified === true && typeof payload.email === 'string' && payload.sub) return { subject: payload.sub, email: payload.email.trim().toLowerCase() };
  } catch {
    // Jeton faux, périmé ou destiné à un autre site : même réponse.
  }
  throw new Problem(401, 'google_refused', 'Google n’a pas confirmé ce compte. Réessayez.');
}
