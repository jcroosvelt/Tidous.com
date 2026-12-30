import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { IsDefined, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { sql } from 'kysely';
import { CurrentUser, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { DB, type Db } from '../../database/db.js';
import { Push } from '../push/push.service.js';
import { VideoQueries } from '../videos/videos.service.js';
import { subscribedForLife } from '../billing/lifetime.js';

export class StartDto {
  @IsString() @MaxLength(30) username: string;
}

export class DeviceDto {
  /** Clé publique X25519, 32 octets en base64. */
  @Matches(/^[A-Za-z0-9+/]{43}=$/) publicKey: string;
}

/** Message déjà chiffré par l'appareil de l'expéditeur. Aucun champ en clair n'est accepté. */
export class EnvelopeDto {
  @IsIn([1]) v: number;
  @IsUUID() from: string;
  @Matches(/^[A-Za-z0-9+/]{43}=$/) eph: string;
  @IsString() @Length(20, 9000) @Matches(/^[A-Za-z0-9+/=]+$/) box: string;
  /** Clé du message chiffrée pour chaque appareil : { identifiant d'appareil : clé }. */
  @IsObject() keys: Record<string, string>;
}

export class MessageDto {
  @IsDefined() @ValidateNested() @Type(() => EnvelopeDto) envelope: EnvelopeDto;
}

export class BackupDto {
  @Matches(/^[A-Za-z0-9+/]{22}==$/) salt: string;
  @Length(40, 2000) @Matches(/^[A-Za-z0-9+/=]+$/) box: string;
}

export class MessageReportDto {
  @IsIn(['minor', 'harassment', 'violence', 'spam', 'other']) reason: string;
  /** Texte déchiffré par l'appareil, joint avec l'accord de la personne qui signale. */
  @IsString() @MaxLength(2000) excerpt: string;
}

export class AudioDto {
  /** Son déjà chiffré par l'appareil. */
  @Length(40, 700_000) @Matches(/^[A-Za-z0-9+/=]+$/) data: string;
}

/** Messages vocaux d'un compte sur 24 heures : ils sont gardés dans la base, qui n'est pas sans fond. */
const AUDIO_PER_DAY = 40_000_000;

/** Appareils par compte qui reçoivent les nouveaux messages : les plus récents. */
const DEVICES = 5;

const notFound = () => new Problem(404, 'not_found', 'Conversation introuvable.');

/** Clés publiques des appareils. Une clé enregistrée ne change jamais : un appareil neuf prend un nouvel identifiant. */
@Controller({ path: 'devices', version: '1' })
export class DevicesController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Put(':deviceId') @HttpCode(204)
  async register(@CurrentUser() user: AuthUser, @Param('deviceId', ParseUUIDPipe) deviceId: string, @Body() dto: DeviceDto) {
    await this.db.insertInto('device_keys').values({ user_id: user.id, device_id: deviceId, public_key: dto.publicKey }).onConflict((c) => c.doNothing()).execute();
    const row = await this.db.selectFrom('device_keys').select('public_key').where('user_id', '=', user.id).where('device_id', '=', deviceId).executeTakeFirstOrThrow();
    if (row.public_key !== dto.publicKey) throw new Problem(409, 'device_key_conflict', 'Cet appareil a déjà une autre clé.');
  }
}

/** La clé de messagerie, chiffrée, pour retrouver ses conversations sur un autre téléphone. */
@Controller({ path: 'key-backup', version: '1' })
export class KeyBackupController {
  constructor(@Inject(DB) private readonly db: Db) {}

  // Peu d'essais : la sauvegarde ne doit pas se télécharger en boucle.
  @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Get()
  async show(@CurrentUser() user: AuthUser) {
    return { backup: await this.db.selectFrom('key_backups').select(['salt', 'box']).where('user_id', '=', user.id).executeTakeFirst() ?? null };
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Put() @HttpCode(204)
  async save(@CurrentUser() user: AuthUser, @Body() dto: BackupDto) {
    await this.db.insertInto('key_backups').values({ user_id: user.id, salt: dto.salt, box: dto.box })
      .onConflict((c) => c.column('user_id').doUpdateSet({ salt: dto.salt, box: dto.box, updated_at: new Date() })).execute();
  }
}

/** Messages privés entre deux comptes. Seuls les deux participants y ont accès. */
export class ThreadDto {
  /** Nombre des derniers messages demandés. */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2000) limit: number = 100;
}

@Controller({ path: 'conversations', version: '1' })
export class MessagingController {
  constructor(@Inject(DB) private readonly db: Db, private readonly videos: VideoQueries, private readonly push: Push) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const rows = await sql<{ id: string; username: string; displayName: string; body: string; senderId: string; senderKey: string | null; lastAt: Date; unread: string }>`
      SELECT c.id, p.username, p.display_name AS "displayName", m.body, m.sender_id AS "senderId", m.created_at AS "lastAt",
        (SELECT public_key FROM device_keys k WHERE k.user_id = m.sender_id AND k.device_id::text = m.body::jsonb ->> 'from') AS "senderKey",
        (SELECT count(*) FROM messages u WHERE u.conversation_id = c.id AND u.sender_id <> ${user.id} AND u.read_at IS NULL) AS unread
      FROM conversations c
      JOIN user_profiles p ON p.user_id = CASE WHEN c.user_a = ${user.id} THEN c.user_b ELSE c.user_a END
      JOIN LATERAL (SELECT body, sender_id, created_at FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC LIMIT 1) m ON true
      WHERE ${user.id} IN (c.user_a, c.user_b)
      ORDER BY c.updated_at DESC LIMIT 100`.execute(this.db);
    return { items: rows.rows.map(({ body, ...r }) => ({ ...r, unread: Number(r.unread), envelope: JSON.parse(body) as EnvelopeDto })) };
  }

  /** Ouvre la conversation avec [username], ou retrouve celle qui existe. */
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post()
  async start(@CurrentUser() user: AuthUser, @Body() dto: StartDto) {
    const target = await this.db.selectFrom('user_profiles').innerJoin('users', 'users.id', 'user_profiles.user_id').select(['users.id', 'visibility'])
      .where(sql<string>`lower(username)`, '=', dto.username.toLowerCase()).where('users.status', '=', 'active').executeTakeFirst();
    if (!target || (await this.videos.blocked(user.id, target.id))) throw new Problem(404, 'user_not_found', 'Utilisateur introuvable.');
    if (target.id === user.id) throw new Problem(400, 'cannot_message_self', 'Vous ne pouvez pas vous écrire.');
    const [user_a, user_b] = [user.id, target.id].sort() as [string, string];
    const existing = await this.db.selectFrom('conversations').select('id').where('user_a', '=', user_a).where('user_b', '=', user_b).executeTakeFirst();
    if (existing) return existing;
    await this.requireSubscription(user.id, target.id);
    // Un profil privé ne peut pas être contacté par un inconnu.
    if (target.visibility === 'private') throw new Problem(404, 'user_not_found', 'Utilisateur introuvable.');
    return this.db.insertInto('conversations').values({ user_a, user_b }).onConflict((c) => c.columns(['user_a', 'user_b']).doUpdateSet({ user_a })).returning('id').executeTakeFirstOrThrow();
  }

  @Get(':id')
  async show(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() { limit }: ThreadDto) {
    const other = await this.other(user, id);
    await this.db.updateTable('messages').set({ read_at: new Date() }).where('conversation_id', '=', id).where('sender_id', '<>', user.id).where('read_at', 'is', null).execute();
    const profile = await this.db.selectFrom('user_profiles').select(['username', 'display_name as displayName']).where('user_id', '=', other).executeTakeFirstOrThrow();
    const rows = await this.db.selectFrom('messages').select(['id', 'sender_id', 'body', 'created_at', 'read_at']).where('conversation_id', '=', id).orderBy('created_at', 'desc').limit(limit + 1).execute();
    const more = rows.length > limit;
    if (more) rows.pop();
    const blocks = await this.db.selectFrom('user_blocks').select('blocker_user_id').where('blocker_user_id', '=', user.id).where('blocked_user_id', '=', other).executeTakeFirst();
    const all = await this.db.selectFrom('device_keys').selectAll().where('user_id', 'in', [user.id, other]).execute();
    const keys = new Map(all.map((k) => [`${k.user_id}:${k.device_id}`, k.public_key]));
    return {
      userId: other, ...profile, gone: !(await this.active(other)), canWrite: (await this.active(other)) && (await this.canWrite(user.id, other)), iBlocked: Boolean(blocks), blocked: await this.videos.blocked(user.id, other),
      devices: await this.devices(user.id, other),
      more,
      items: rows.reverse().map((m) => {
        const envelope = JSON.parse(m.body) as EnvelopeDto;
        return { id: m.id, mine: m.sender_id === user.id, senderId: m.sender_id, envelope, senderKey: keys.get(`${m.sender_id}:${envelope.from}`) ?? null, createdAt: m.created_at, read: m.read_at !== null };
      }),
    };
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } }) @Post(':id/messages') @HttpCode(204)
  async send(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MessageDto) {
    const other = await this.other(user, id);
    if (await this.videos.blocked(user.id, other)) throw new Problem(403, 'blocked', 'Vous ne pouvez plus vous écrire.');
    await this.requireActive(other);
    await this.requireSubscription(user.id, other);
    const { envelope } = dto;
    const devices = await this.devices(user.id, other);
    const allowed = new Set(devices.map((d) => d.deviceId));
    const entries = Object.entries(envelope.keys);
    const valid = devices.some((d) => d.userId === user.id && d.deviceId === envelope.from)
      && entries.length <= DEVICES * 2 && entries.every(([id_, key]) => allowed.has(id_) && typeof key === 'string' && /^[A-Za-z0-9+/=]{40,120}$/.test(key))
      && devices.some((d) => d.userId === other && d.deviceId in envelope.keys);
    if (!valid) throw new Problem(400, 'invalid_envelope', 'Message mal chiffré : rouvrez la conversation puis réessayez.');
    const body = JSON.stringify({ v: envelope.v, from: envelope.from, eph: envelope.eph, box: envelope.box, keys: envelope.keys });
    await this.db.insertInto('messages').values({ conversation_id: id, sender_id: user.id, body }).execute();
    await this.db.updateTable('conversations').set({ updated_at: new Date() }).where('id', '=', id).execute();
    await this.push.message(other, user.id);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post(':id/messages/:messageId/reports') @HttpCode(204)
  async report(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('messageId', ParseUUIDPipe) messageId: string, @Body() dto: MessageReportDto) {
    await this.other(user, id);
    const message = await this.db.selectFrom('messages').select('id').where('id', '=', messageId).where('conversation_id', '=', id).where('sender_id', '<>', user.id).executeTakeFirst();
    if (!message) throw new Problem(404, 'not_found', 'Message introuvable.');
    await this.db.insertInto('message_reports').values({ message_id: messageId, reporter_user_id: user.id, reason: dto.reason, excerpt: dto.excerpt.trim() }).onConflict((c) => c.doNothing()).execute();
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post(':id/audio')
  async upload(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AudioDto) {
    const other = await this.other(user, id);
    if (await this.videos.blocked(user.id, other)) throw new Problem(403, 'blocked', 'Vous ne pouvez plus vous écrire.');
    await this.requireActive(other);
    await this.requireSubscription(user.id, other);
    const { total } = await this.db.selectFrom('message_audio').select(sql<string>`coalesce(sum(length(data)), 0)`.as('total'))
      .where('sender_id', '=', user.id).where('created_at', '>', new Date(Date.now() - 86_400_000)).executeTakeFirstOrThrow();
    if (Number(total) + dto.data.length > AUDIO_PER_DAY) throw new Problem(429, 'audio_quota', 'Vous avez envoyé beaucoup de messages vocaux. Réessayez demain.');
    return this.db.insertInto('message_audio').values({ conversation_id: id, sender_id: user.id, data: dto.data }).returning('id').executeTakeFirstOrThrow();
  }

  @Get(':id/audio/:audioId')
  async audio(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('audioId', ParseUUIDPipe) audioId: string) {
    await this.other(user, id);
    const row = await this.db.selectFrom('message_audio').select('data').where('id', '=', audioId).where('conversation_id', '=', id).executeTakeFirst();
    if (!row) throw new Problem(404, 'not_found', 'Message vocal introuvable.');
    return row;
  }

  /** Faux quand le compte a été supprimé ou suspendu. */
  private async active(userId: string) {
    return Boolean(await this.db.selectFrom('users').select('id').where('id', '=', userId).where('status', '=', 'active').executeTakeFirst());
  }

  private async requireActive(userId: string) {
    if (!(await this.active(userId))) throw new Problem(403, 'account_gone', 'Ce compte n’est plus disponible.');
  }

  /** Un créateur reçoit les messages de ses abonnés et des autres créateurs ; un compte ordinaire les reçoit de tous. */
  private async canWrite(sender: string, recipient: string) {
    const creator = await this.verifiedCreator(recipient);
    if (!creator || (await this.verifiedCreator(sender)) || (await subscribedForLife(this.db, sender))) return true;
    const right = await this.db.selectFrom('entitlements').select('id').where('user_id', '=', sender).where('kind', '=', 'creator').where('creator_id', '=', creator.id).where('ends_at', '>', new Date()).executeTakeFirst();
    return Boolean(right);
  }

  private verifiedCreator(userId: string) {
    return this.db.selectFrom('creator_accounts').innerJoin('performers', 'performers.declared_by', 'creator_accounts.user_id').select('creator_accounts.id')
      .where('creator_accounts.user_id', '=', userId).where('performers.is_self', '=', true).where('performers.status', '=', 'verified').executeTakeFirst();
  }

  private async requireSubscription(sender: string, recipient: string) {
    if (!(await this.canWrite(sender, recipient))) throw new Problem(403, 'subscription_required', 'Seuls les abonnés de ce créateur peuvent lui écrire.');
  }

  private async devices(a: string, b: string) {
    const rows = await sql<{ userId: string; deviceId: string; publicKey: string }>`
      SELECT user_id AS "userId", device_id AS "deviceId", public_key AS "publicKey" FROM (
        SELECT *, row_number() OVER (PARTITION BY user_id ORDER BY created_at DESC) AS n FROM device_keys WHERE user_id IN (${a}, ${b})
      ) k WHERE n <= ${DEVICES} ORDER BY user_id, device_id`.execute(this.db);
    return rows.rows;
  }

  private async other(user: AuthUser, id: string) {
    const row = await this.db.selectFrom('conversations').select(['user_a', 'user_b']).where('id', '=', id).executeTakeFirst();
    if (!row || (row.user_a !== user.id && row.user_b !== user.id)) throw notFound();
    return row.user_a === user.id ? row.user_b : row.user_a;
  }
}
