import { resolveTxt } from 'node:dns/promises';
import { Body, Controller, Delete, Get, HttpCode, Inject, Injectable, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsString, Length, Matches } from 'class-validator';
import { CurrentUser, Public, Roles, type AuthUser } from '../../common/auth.guard.js';
import { randomToken } from '../../common/crypto.js';
import { Trim } from '../../common/input.js';
import { Problem } from '../../common/problem.js';
import { CONFIG, type Config } from '../../config/env.js';
import { DB, type Db } from '../../database/db.js';
import { requireCreator } from '../performers/creator.js';
import { baseDomain, hostOwner } from './hosts.js';

/** Abonnés (personnes qui suivent le créateur) nécessaires pour obtenir une adresse. */
export const FOLLOWERS_REQUIRED = 1000;
/** Adresses que Tidous garde pour lui ou qui tromperaient. */
const RESERVED = new Set('www api app admin administration root mail email smtp ftp ns1 ns2 cdn static assets media blog shop help aide support contact securite security paiement payment pay moncash natcash tidous officiel official legal privacy status dev test staging web'.split(' '));

export class HandleDto {
  @Trim() @IsString() @Matches(/^[a-zA-Z0-9][a-zA-Z0-9-]{1,28}[a-zA-Z0-9]$/, { message: 'handle' }) handle: string;
}
export class DomainDto {
  // Au moins deux parties, lettres, chiffres et tirets : « mariaofficiel.com ».
  @Trim() @IsString() @Length(4, 253) @Matches(/^(?=.{4,253}$)([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,24}$/, { message: 'domain' }) domain: string;
}
export class ResolveDto {
  @IsString() @Length(1, 260) host: string;
}

@Injectable()
export class Dns {
  async txt(name: string): Promise<string[]> {
    try {
      return (await resolveTxt(name)).map((parts) => parts.join(''));
    } catch {
      return [];
    }
  }
}

const recordName = (domain: string) => `_tidous.${domain}`;
const recordValue = (token: string) => `tidous-verification=${token}`;
const taken = (code: string, detail: string) => new Problem(409, code, detail);

@Controller({ path: 'addresses', version: '1' })
export class AddressesController {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly config: Config, private readonly dns: Dns) {}

  /** Appelée par le site à l'ouverture d'une adresse de créateur. */
  @Public() @Get('resolve')
  async resolve(@Query() query: ResolveDto) {
    const owner = await hostOwner(this.db, this.config, query.host);
    if (!owner) throw new Problem(404, 'address_not_found', 'Aucun créateur à cette adresse.');
    // Un nom de domaine personnel renvoie vers le site, où la personne est déjà connectée.
    const base = baseDomain(this.config);
    return { username: owner.username, url: owner.handle ? `https://${owner.handle}.${base}/` : `https://${base}/#/c/${owner.username}` };
  }

  @Get('me')
  async mine(@CurrentUser() user: AuthUser) {
    const { creatorId, followers, verified } = await this.status(user.id);
    const row = creatorId ? await this.db.selectFrom('creator_addresses').selectAll().where('creator_id', '=', creatorId).executeTakeFirst() : undefined;
    return {
      verified,
      followers,
      required: FOLLOWERS_REQUIRED,
      eligible: verified && followers >= FOLLOWERS_REQUIRED,
      baseDomain: baseDomain(this.config),
      // Faux tant que le nom de domaine de Tidous n'est pas acheté et relié.
      live: Boolean(this.config.creatorDomain),
      handle: row?.handle ?? null,
      domain: row?.domain ?? null,
      domainStatus: row?.domain_status ?? 'none',
      record: row?.domain && row.domain_status === 'pending' ? { name: recordName(row.domain), value: recordValue(row.domain_token!) } : null,
    };
  }

  @Put('me/handle') @HttpCode(204) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async handle(@CurrentUser() user: AuthUser, @Body() dto: HandleDto) {
    const creatorId = await this.eligible(user.id);
    const handle = dto.handle.toLowerCase();
    if (RESERVED.has(handle)) throw taken('handle_reserved', 'Cette adresse est réservée.');
    const other = await this.db.selectFrom('creator_addresses').select('creator_id').where('handle', '=', handle).where('creator_id', '!=', creatorId).executeTakeFirst();
    if (other) throw taken('handle_taken', 'Cette adresse est déjà prise.');
    await this.db.insertInto('creator_addresses').values({ creator_id: creatorId, handle }).onConflict((c) => c.column('creator_id').doUpdateSet({ handle, updated_at: new Date() })).execute();
  }

  @Put('me/domain') @HttpCode(204) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async domain(@CurrentUser() user: AuthUser, @Body() dto: DomainDto) {
    const creatorId = await this.eligible(user.id);
    const domain = dto.domain.toLowerCase();
    const base = baseDomain(this.config);
    if (domain === base || domain.endsWith(`.${base}`) || domain.endsWith('.vercel.app')) throw new Problem(400, 'domain_not_allowed', 'Indiquez un nom de domaine qui vous appartient.');
    const current = await this.db.selectFrom('creator_addresses').select('domain').where('creator_id', '=', creatorId).executeTakeFirst();
    if (current?.domain === domain) return;
    const values = { domain, domain_token: randomToken(), domain_status: 'pending' as const, updated_at: new Date() };
    await this.db.insertInto('creator_addresses').values({ creator_id: creatorId, ...values }).onConflict((c) => c.column('creator_id').doUpdateSet(values)).execute();
  }

  @Post('me/domain/check') @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async check(@CurrentUser() user: AuthUser) {
    const creatorId = await this.eligible(user.id);
    const row = await this.db.selectFrom('creator_addresses').selectAll().where('creator_id', '=', creatorId).executeTakeFirst();
    if (!row?.domain) throw new Problem(404, 'domain_missing', 'Indiquez d’abord votre nom de domaine.');
    if (row.domain_status !== 'pending') return { domainStatus: row.domain_status };
    const found = await this.dns.txt(recordName(row.domain));
    if (!found.includes(recordValue(row.domain_token!))) return { domainStatus: 'pending' };
    const other = await this.db.selectFrom('creator_addresses').select('creator_id').where('domain', '=', row.domain).where('domain_status', 'in', ['verified', 'active']).executeTakeFirst();
    if (other) throw taken('domain_taken', 'Ce nom de domaine est déjà relié à un autre créateur.');
    await this.db.updateTable('creator_addresses').set({ domain_status: 'verified', updated_at: new Date() }).where('creator_id', '=', creatorId).execute();
    return { domainStatus: 'verified' };
  }

  @Delete('me/domain') @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser) {
    const { creatorId } = await this.status(user.id);
    if (!creatorId) return;
    await this.db.updateTable('creator_addresses').set({ domain: null, domain_token: null, domain_status: 'none', updated_at: new Date() }).where('creator_id', '=', creatorId).execute();
  }

  /** Domaines prouvés : à ajouter chez l'hébergeur, puis à déclarer actifs. */
  @Roles('admin') @Get('domains')
  async domains() {
    const items = await this.db.selectFrom('creator_addresses as a').innerJoin('creator_accounts as c', 'c.id', 'a.creator_id').innerJoin('user_profiles as p', 'p.user_id', 'c.user_id')
      .select(['a.creator_id as creatorId', 'p.username', 'a.domain', 'a.domain_status as status'])
      .where('a.domain_status', 'in', ['verified', 'active']).orderBy('a.domain_status', 'desc').orderBy('a.updated_at').limit(200).execute();
    return { items };
  }

  @Roles('admin') @Post('domains/:creatorId/activate') @HttpCode(204)
  async activate(@CurrentUser() admin: AuthUser, @Param('creatorId', ParseUUIDPipe) creatorId: string) {
    const result = await this.db.updateTable('creator_addresses').set({ domain_status: 'active', updated_at: new Date() }).where('creator_id', '=', creatorId).where('domain_status', '=', 'verified').executeTakeFirst();
    if (!result.numUpdatedRows) throw new Problem(404, 'domain_missing', 'Ce domaine n’attend pas d’activation.');
    await this.db.insertInto('audit_logs').values({ actor_user_id: admin.id, action: 'domain.activate', target_type: 'creator', target_id: creatorId }).execute();
  }

  private async status(userId: string) {
    const account = await this.db.selectFrom('creator_accounts').select('id').where('user_id', '=', userId).executeTakeFirst();
    const verified = Boolean(await this.db.selectFrom('performers').select('id').where('declared_by', '=', userId).where('is_self', '=', true).where('status', '=', 'verified').executeTakeFirst());
    const { n } = await this.db.selectFrom('follows').select((eb) => eb.fn.countAll().as('n')).where('creator_user_id', '=', userId).executeTakeFirstOrThrow();
    return { creatorId: account?.id, verified, followers: Number(n) };
  }

  /** Vérifié et assez suivi. Le seuil vaut pour obtenir ou changer une adresse : une baisse ensuite ne la retire pas. */
  private async eligible(userId: string) {
    await requireCreator(this.db, userId);
    const { creatorId, followers } = await this.status(userId);
    if (followers < FOLLOWERS_REQUIRED) throw new Problem(403, 'followers_required', 'Il faut au moins 1000 abonnés pour avoir votre adresse.');
    if (creatorId) return creatorId;
    const row = await this.db.insertInto('creator_accounts').values({ user_id: userId }).returning('id').executeTakeFirstOrThrow();
    return row.id;
  }
}
