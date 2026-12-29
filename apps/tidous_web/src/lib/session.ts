import { accept, api, forget, restore } from './api';
import { forgetKey } from './messaging';
import { forgetPush } from './push';
import { storedValue, storeValue } from './i18n';
import { resetQueries } from './query';
import { signal } from './store';

export type Profile = { id: string; username: string; displayName: string; email: string; bio?: string; visibility?: string; roles?: string[]; hasPassword?: boolean };

const SIGNED = 'tidous.signed';

export const session = signal<{ loading: boolean; user: Profile | null }>({ loading: true, user: null });

/** Vrai si ce navigateur était connecté la dernière fois : on évite alors de reposer la question de l'âge. */
export const signedBefore = () => storedValue(SIGNED) !== null;

function set(user: Profile | null): void {
  storeValue(SIGNED, user ? '1' : null);
  const changed = session.get().user?.id !== user?.id;
  session.set({ loading: false, user });
  if (changed) resetQueries();
}

export const isModerator = (user: Profile) => user.roles?.some((r) => r === 'moderator' || r === 'admin') ?? false;
export const isAdmin = (user: Profile) => user.roles?.includes('admin') ?? false;

const me = () => api<Profile>('GET', '/v1/profiles/me');

/** Le profil vient d'être modifié : même compte, rien d'autre à relire. */
export const updated = (user: Profile) => session.set({ loading: false, user });

export async function startSession(): Promise<void> {
  try {
    set((await restore()) ? await me() : null);
  } catch {
    // Serveur injoignable au démarrage : on propose la connexion, sans oublier que ce navigateur était connecté.
    session.set({ loading: false, user: null });
  }
}

async function open(path: string, body: unknown): Promise<void> {
  accept(await api<{ accessToken: string }>('POST', path, body));
  set(await me());
}

export const login = (email: string, password: string) => open('/v1/auth/login', { email, password });

export const register = (account: { email: string; password: string; username: string; dateOfBirth: string }) =>
  open('/v1/auth/register', { ...account, displayName: account.username, acceptTerms: true, acceptAdultContent: true });

export const googleLogin = (body: { credential: string; password?: string; username?: string; dateOfBirth?: string; acceptTerms?: boolean; acceptAdultContent?: boolean }) =>
  open('/v1/auth/google', body);

export async function logout(): Promise<void> {
  await forgetPush().catch(() => {});
  try {
    await api('POST', '/v1/auth/logout');
  } catch {
    // La session locale est effacée de toute façon.
  }
  forget();
  set(null);
}

/** Le mot de passe actuel, ou pour un compte Google qui n'en a pas, une nouvelle confirmation Google. */
export type Proof = { password?: string; google?: string };

export async function changePassword(proof: Proof, password: string): Promise<void> {
  await api('POST', '/v1/account/password', { current: proof.password, google: proof.google, password });
  updated(await me());
}

export async function deleteAccount(proof: Proof): Promise<void> {
  await api('POST', '/v1/account/delete', proof);
  const id = session.get().user?.id;
  if (id) forgetKey(id);
  forget();
  set(null);
}
