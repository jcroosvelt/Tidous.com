import { Inject, Injectable } from '@nestjs/common';
import { hash, verify } from 'argon2';
import { createHmac } from 'node:crypto';
import { SignJWT } from 'jose';
import { sql } from 'kysely';
import { hashIp, randomToken, sha256 } from '../../common/crypto.js';
import { forget, hit, hits } from '../../common/rate-limit.js';
import { Problem } from '../../common/problem.js';
import { CONFIG, type Config } from '../../config/env.js';
import { DB, type Db } from '../../database/db.js';
import { EMAIL, type EmailSender } from '../../integrations/email/email.sender.js';
import { isAdult } from './age.js';
import type { GoogleDto, LoginDto, RegisterDto } from './auth.dto.js';
import { verifyGoogle } from './google.js';

export const REFRESH_DAYS = 30;
/** Mots de passe faux acceptés pour un compte en 15 minutes. */
const LOGIN_TRIES = 20;
export const TERMS_VERSION = '2026-12-draft';
export interface Client { ip: string; device?: string }
export interface Tokens { accessToken: string; refreshToken: string }

@Injectable()
export class AuthService {
  private readonly dummyHash = hash(randomToken());

  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly config: Config, @Inject(EMAIL) private readonly email: EmailSender) {}

  async register(dto: RegisterDto, client: Client): Promise<Tokens> {
    const passwordHash = await hash(dto.password);
    const account = { email: dto.email.trim().toLowerCase(), username: dto.username, displayName: dto.displayName, dateOfBirth: dto.dateOfBirth, passwordHash, passwordSet: true, verified: null };
    return this.openSession(await this.createAccount(account, client), client);
  }

  async login(dto: LoginDto, client: Client): Promise<Tokens> {
    return this.openSession(await this.checkPassword(dto.email, dto.password), client);
  }

  private async checkPassword(email: string, password: string): Promise<string> {
    // Compte par compte aussi : un robot qui change d'adresse ne peut pas essayer des milliers de mots de passe.
    const key = `login:${createHmac('sha256', this.config.jwtSecret).update(email.trim().toLowerCase()).digest('hex')}`;
    if ((await hits(this.db, key)) >= LOGIN_TRIES) throw new Problem(429, 'too_many_attempts', 'Trop d’essais pour ce compte. Réessayez dans 15 minutes.');
    const user = await this.db.selectFrom('users').select(['id', 'password_hash', 'status']).where(sql<string>`lower(email)`, '=', email.trim().toLowerCase()).executeTakeFirst();
    // Même travail si le compte n'existe pas, pour ne pas le révéler par le temps de réponse.
    const valid = await verify(user?.password_hash ?? (await this.dummyHash), password);
    if (!user || !valid || user.status !== 'active') {
      await hit(this.db, key, 15 * 60_000);
      throw new Problem(401, 'invalid_credentials', 'E-mail ou mot de passe incorrect.');
    }
    await forget(this.db, key);
    return user.id;
  }

  /** Redonne son mot de passe avant une action sur l'argent. Mêmes limites d'essais qu'à la connexion. */
  async confirm(userId: string, sessionId: string, password: string) {
    const { email, password_set } = await this.db.selectFrom('users').select(['email', 'password_set']).where('id', '=', userId).executeTakeFirstOrThrow();
    if (!password_set) throw new Problem(409, 'no_password', 'Déconnectez-vous puis reconnectez-vous pour confirmer.');
    try {
      await this.checkPassword(email, password);
    } catch (e) {
      // Pas de 401 ici : la connexion reste valable, seul le mot de passe est faux.
      if (e instanceof Problem && e.getStatus() === 401) throw new Problem(403, 'wrong_password', 'Mot de passe incorrect.');
      throw e;
    }
    await this.db.updateTable('sessions').set({ confirmed_at: new Date() }).where('id', '=', sessionId).execute();
  }

  /**
   * Connexion avec Google. Un compte déjà créé avec la même adresse n'est relié qu'avec son mot de passe :
   * sans e-mail de confirmation, n'importe qui aurait pu l'ouvrir d'avance avec l'adresse d'un autre.
   */
  async google(dto: GoogleDto, client: Client): Promise<Tokens> {
    const google = await verifyGoogle(this.config, dto.credential);
    const known = await this.db.selectFrom('user_identities').innerJoin('users', 'users.id', 'user_identities.user_id')
      .select(['users.id', 'users.status']).where('provider', '=', 'google').where('subject', '=', google.subject).executeTakeFirst();
    if (known) {
      if (known.status !== 'active') throw new Problem(401, 'account_unavailable', 'Ce compte n’est pas disponible.');
      return this.openSession(known.id, client);
    }
    const identity = { provider: 'google' as const, subject: google.subject };
    const existing = await this.db.selectFrom('users').select('id').where(sql<string>`lower(email)`, '=', google.email).executeTakeFirst();
    if (existing) {
      if (!dto.password) throw new Problem(409, 'google_link_required', 'Un compte existe déjà avec cette adresse. Entrez son mot de passe pour le relier à Google.');
      const userId = await this.checkPassword(google.email, dto.password);
      await this.db.transaction().execute(async (trx) => {
        // Un autre compte Google relié auparavant est remplacé : le mot de passe vient d'être prouvé.
        await trx.deleteFrom('user_identities').where('user_id', '=', userId).where('provider', '=', 'google').execute();
        await trx.insertInto('user_identities').values({ ...identity, user_id: userId }).execute();
        await trx.updateTable('users').set({ email_verified_at: new Date() }).where('id', '=', userId).execute();
      });
      return this.openSession(userId, client);
    }
    const { username, dateOfBirth } = dto;
    if (!username || !dateOfBirth || !dto.acceptTerms || !dto.acceptAdultContent) throw new Problem(409, 'google_signup_required', 'Choisissez un pseudo et donnez votre date de naissance.');
    const account = { email: google.email, username, displayName: username, dateOfBirth, passwordHash: await hash(randomToken()), passwordSet: false, verified: new Date() };
    return this.openSession(await this.createAccount(account, client, identity), client);
  }

  private async createAccount(
    account: { email: string; username: string; displayName: string; dateOfBirth: string; passwordHash: string; passwordSet: boolean; verified: Date | null },
    client: Client, identity?: { provider: 'google'; subject: string },
  ): Promise<string> {
    // La plateforme contient des contenus adultes : inscription réservée aux majeurs.
    if (!isAdult(account.dateOfBirth)) throw new Problem(403, 'underage', 'Tidous est réservé aux personnes de 18 ans et plus.');
    try {
      return await this.db.transaction().execute(async (trx) => {
        const { id } = await trx.insertInto('users').values({ email: account.email, password_hash: account.passwordHash, password_set: account.passwordSet, date_of_birth: account.dateOfBirth, email_verified_at: account.verified }).returning('id').executeTakeFirstOrThrow();
        await trx.insertInto('user_profiles').values({ user_id: id, username: account.username, display_name: account.displayName }).execute();
        await trx.insertInto('user_roles').values({ user_id: id, role_key: 'member' }).execute();
        if (identity) await trx.insertInto('user_identities').values({ ...identity, user_id: id }).execute();
        const ip = hashIp(client.ip, this.config.jwtSecret);
        await trx.insertInto('user_consents').values((['terms', 'adult_content'] as const).map((kind) => ({ user_id: id, kind, version: TERMS_VERSION, granted: true, ip_hash: ip }))).execute();
        return id;
      });
    } catch (error) {
      const constraint = (error as { constraint?: string }).constraint;
      if (constraint === 'users_email_key') throw new Problem(409, 'email_taken', 'Cette adresse e-mail est déjà utilisée.');
      if (constraint === 'user_profiles_username_key') throw new Problem(409, 'username_taken', "Ce nom d'utilisateur est déjà pris.");
      throw error;
    }
  }

  /** Rotation : chaque jeton ne sert qu'une fois ; sa réutilisation ferme la session. */
  async refresh(token: string): Promise<Tokens> {
    const [sessionId, secret] = token.split('.');
    const invalid = new Problem(401, 'invalid_refresh_token', 'Session expirée, reconnectez-vous.');
    if (!secret || !/^[0-9a-f-]{36}$/.test(sessionId)) throw invalid;
    const next = randomToken();
    const userId = await this.db.transaction().execute(async (trx) => {
      const s = await trx.selectFrom('sessions').innerJoin('users', 'users.id', 'sessions.user_id')
        .select(['sessions.user_id', 'refresh_token_hash', 'previous_token_hash', 'revoked_at', 'expires_at', 'users.status'])
        .where('sessions.id', '=', sessionId).forUpdate().executeTakeFirst();
      if (!s || s.revoked_at || s.expires_at <= new Date() || s.status !== 'active') return null;
      const presented = sha256(secret);
      if (presented === s.previous_token_hash) {
        await trx.updateTable('sessions').set({ revoked_at: new Date() }).where('id', '=', sessionId).execute();
        return null; // la révocation doit être validée, donc pas d'exception ici
      }
      if (presented !== s.refresh_token_hash) return null;
      await trx.updateTable('sessions').set({ refresh_token_hash: sha256(next), previous_token_hash: presented }).where('id', '=', sessionId).execute();
      return s.user_id;
    });
    if (!userId) throw invalid;
    return { accessToken: await this.accessToken(userId, sessionId), refreshToken: `${sessionId}.${next}` };
  }

  async revoke(userId: string, sessionId: string) {
    const result = await this.db.updateTable('sessions').set({ revoked_at: new Date() }).where('id', '=', sessionId).where('user_id', '=', userId).where('revoked_at', 'is', null).executeTakeFirst();
    if (!result.numUpdatedRows) throw new Problem(404, 'session_not_found', 'Session introuvable.');
  }

  sessions(userId: string) {
    return this.db.selectFrom('sessions').select(['id', 'device_label', 'created_at', 'expires_at']).where('user_id', '=', userId)
      .where('revoked_at', 'is', null).where('expires_at', '>', new Date()).orderBy('created_at', 'desc').limit(50).execute();
  }

  async requestEmailToken(email: string, purpose: 'verify_email' | 'reset_password') {
    if (!this.email.configured) throw new Problem(503, 'email_not_configured', "L'envoi d'e-mails n'est pas encore activé.");
    const user = await this.db.selectFrom('users').select(['id', 'email']).where(sql<string>`lower(email)`, '=', email.trim().toLowerCase()).where('status', '=', 'active').executeTakeFirst();
    if (!user) return; // même réponse : on ne révèle pas quels comptes existent
    const token = randomToken();
    const minutes = purpose === 'reset_password' ? 30 : 24 * 60;
    await this.db.insertInto('one_time_tokens').values({ token_hash: sha256(token), user_id: user.id, purpose, expires_at: new Date(Date.now() + minutes * 60_000) }).execute();
    await this.email.send(user.email, purpose === 'reset_password' ? 'Réinitialiser votre mot de passe' : 'Confirmer votre adresse e-mail', `Code : ${token}`);
  }

  async verifyEmail(token: string) {
    await this.consume(token, 'verify_email', async (trx, userId) => {
      await trx.updateTable('users').set({ email_verified_at: new Date() }).where('id', '=', userId).execute();
    });
  }

  async resetPassword(token: string, password: string) {
    const passwordHash = await hash(password);
    await this.consume(token, 'reset_password', async (trx, userId) => {
      await trx.updateTable('users').set({ password_hash: passwordHash, password_set: true, updated_at: new Date() }).where('id', '=', userId).execute();
      await trx.updateTable('sessions').set({ revoked_at: new Date() }).where('user_id', '=', userId).where('revoked_at', 'is', null).execute();
    });
  }

  private consume(token: string, purpose: 'verify_email' | 'reset_password', apply: (trx: Db, userId: string) => Promise<void>) {
    return this.db.transaction().execute(async (trx) => {
      const row = await trx.updateTable('one_time_tokens').set({ used_at: new Date() }).where('token_hash', '=', sha256(token)).where('purpose', '=', purpose)
        .where('used_at', 'is', null).where('expires_at', '>', new Date()).returning('user_id').executeTakeFirst();
      if (!row) throw new Problem(400, 'invalid_token', 'Code invalide ou expiré.');
      await apply(trx, row.user_id);
    });
  }

  private async openSession(userId: string, client: Client): Promise<Tokens> {
    const secret = randomToken();
    const { id } = await this.db.insertInto('sessions').values({
      user_id: userId, refresh_token_hash: sha256(secret), device_label: client.device?.slice(0, 200) ?? null,
      ip_hash: hashIp(client.ip, this.config.jwtSecret), expires_at: new Date(Date.now() + REFRESH_DAYS * 86_400_000),
    }).returning('id').executeTakeFirstOrThrow();
    return { accessToken: await this.accessToken(userId, id), refreshToken: `${id}.${secret}` };
  }

  private accessToken(userId: string, sessionId: string) {
    return new SignJWT({ sid: sessionId }).setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setIssuedAt().setExpirationTime('15m')
      .sign(new TextEncoder().encode(this.config.jwtSecret));
  }
}
