import { CanActivate, createParamDecorator, ExecutionContext, Inject, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { jwtVerify } from 'jose';
import { CONFIG, type Config } from '../config/env.js';
import { DB, type Db, type Role } from '../database/db.js';
import { Problem } from './problem.js';

export interface AuthUser { id: string; sessionId: string; roles: Role[] }
type AuthRequest = FastifyRequest & { user?: AuthUser };

export const Public = () => SetMetadata('auth', 'public');
/** Accessible sans compte, mais identifie l'utilisateur s'il envoie un jeton valide. */
export const OptionalAuth = () => SetMetadata('auth', 'optional');
export const Roles = (...roles: Role[]) => SetMetadata('roles', roles);
/** Action sur l'argent : le mot de passe doit avoir été donné dans les dix dernières minutes. */
export const Sensitive = () => SetMetadata('sensitive', true);
const RECENT_MS = 10 * 60_000;
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AuthRequest>().user);

/** Protégé par défaut : une route n'est ouverte que si elle le déclare. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, @Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly config: Config) {}

  async canActivate(context: ExecutionContext) {
    const targets = [context.getHandler(), context.getClass()];
    const mode = this.reflector.getAllAndOverride<string>('auth', targets);
    if (mode === 'public') return true;
    const request = context.switchToHttp().getRequest<AuthRequest>();
    request.user = await authenticate(this.db, this.config.jwtSecret, request.headers.authorization);
    if (!request.user) {
      // Un jeton périmé répond 401 même sur une route ouverte, pour que l'application le renouvelle.
      if (mode === 'optional' && !request.headers.authorization) return true;
      throw new Problem(401, 'unauthenticated', 'Connexion requise.');
    }
    const roles = this.reflector.getAllAndOverride<Role[]>('roles', targets);
    if (roles && !roles.some((r) => request.user!.roles.includes(r))) throw new Problem(403, 'forbidden', 'Accès refusé.');
    if (this.reflector.getAllAndOverride<boolean>('sensitive', targets)) await this.requireRecent(request.user.sessionId);
    return true;
  }

  /** Un jeton volé ne suffit pas : il faut une connexion toute récente ou le mot de passe. */
  private async requireRecent(sessionId: string) {
    const since = new Date(Date.now() - RECENT_MS);
    const recent = await this.db.selectFrom('sessions').select('id').where('id', '=', sessionId)
      .where((eb) => eb.or([eb('created_at', '>', since), eb('confirmed_at', '>', since)])).executeTakeFirst();
    if (!recent) throw new Problem(403, 'confirmation_required', 'Confirmez avec votre mot de passe.');
  }
}

/** La personne d'un jeton d'accès, si sa session et son compte sont toujours valides. */
export async function authenticate(db: Db, jwtSecret: string, header?: string): Promise<AuthUser | undefined> {
  if (!header?.startsWith('Bearer ')) return;
  let sub: string, sid: string;
  try {
    const { payload } = await jwtVerify(header.slice(7), new TextEncoder().encode(jwtSecret), { algorithms: ['HS256'] });
    sub = payload.sub as string;
    sid = payload.sid as string;
  } catch {
    return;
  }
  // La session et le compte sont revérifiés : une révocation prend effet tout de suite.
  const session = await db.selectFrom('sessions').innerJoin('users', 'users.id', 'sessions.user_id').select('sessions.id')
    .where('sessions.id', '=', sid).where('users.id', '=', sub).where('users.status', '=', 'active')
    .where('sessions.revoked_at', 'is', null).where('sessions.expires_at', '>', new Date()).executeTakeFirst();
  if (!session) return;
  const roles = await db.selectFrom('user_roles').select('role_key').where('user_id', '=', sub).execute();
  return { id: sub, sessionId: sid, roles: roles.map((r) => r.role_key) };
}
