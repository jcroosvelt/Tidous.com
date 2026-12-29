import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { CurrentUser, OptionalAuth, Roles, type AuthUser } from '../../common/auth.guard.js';
import { Trim } from '../../common/input.js';
import { Problem } from '../../common/problem.js';
import { DB, type Db } from '../../database/db.js';

export const SUBJECTS = ['account', 'payment', 'content', 'privacy', 'other'] as const;

/** Au-delà, la personne attend une réponse avant d'écrire encore. */
const OPEN_AT_MOST = 5;

export class WriteDto {
  @IsIn(SUBJECTS) subject: (typeof SUBJECTS)[number];
  @Trim() @IsString() @Length(10, 2000) body: string;
  /** Sans compte seulement : où répondre. */
  @IsOptional() @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value)) @IsEmail() @MaxLength(254) email?: string;
}

export class HandleDto {
  /** Absent : le message est classé sans réponse dans Tidous. */
  @IsOptional() @Trim() @IsString() @Length(1, 2000) reply?: string;
}

/** Écrire à l'équipe, et ce que l'équipe en fait. */
@Controller({ version: '1' })
export class SupportController {
  constructor(@Inject(DB) private readonly db: Db) {}

  // Ouvert sans compte : une personne filmée, ou dont le compte est suspendu, doit pouvoir écrire.
  @OptionalAuth() @Throttle({ default: { limit: 5, ttl: 3_600_000 } }) @Post('support') @HttpCode(204)
  async write(@Body() dto: WriteDto, @CurrentUser() user?: AuthUser) {
    if (!user && !dto.email) throw new Problem(400, 'email_required', 'Indiquez l’adresse e-mail où vous répondre.');
    if (user) {
      const { n } = await this.db.selectFrom('support_messages').select((eb) => eb.fn.countAll().as('n')).where('user_id', '=', user.id).where('closed_at', 'is', null).executeTakeFirstOrThrow();
      if (Number(n) >= OPEN_AT_MOST) throw new Problem(429, 'too_many_messages', 'Vous avez déjà plusieurs messages en attente. Attendez la réponse de l’équipe.');
    }
    await this.db.insertInto('support_messages').values({ user_id: user?.id ?? null, email: user ? null : dto.email!, subject: dto.subject, body: dto.body }).execute();
  }

  @Get('support/mine')
  async mine(@CurrentUser() user: AuthUser) {
    const items = await this.db.selectFrom('support_messages').select(['id', 'subject', 'body', 'reply', 'replied_at as repliedAt', 'closed_at as closedAt', 'created_at as createdAt'])
      .where('user_id', '=', user.id).orderBy('created_at', 'desc').limit(50).execute();
    return { items };
  }

  /** Les messages en attente, du plus ancien au plus récent, puis les derniers classés. */
  @Roles('admin') @Get('admin/support')
  async inbox() {
    const read = () => this.db.selectFrom('support_messages').leftJoin('user_profiles', 'user_profiles.user_id', 'support_messages.user_id')
      .select(['support_messages.id', 'subject', 'body', 'email', 'username', 'reply', 'closed_at as closedAt', 'support_messages.created_at as createdAt']);
    const [open, closed] = await Promise.all([
      read().where('closed_at', 'is', null).orderBy('support_messages.created_at').limit(100).execute(),
      read().where('closed_at', 'is not', null).orderBy('closed_at', 'desc').limit(20).execute(),
    ]);
    return { open, closed };
  }

  @Roles('admin') @Post('admin/support/:id') @HttpCode(204)
  async handle(@CurrentUser() admin: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: HandleDto) {
    await this.db.transaction().execute(async (trx) => {
      const message = await trx.selectFrom('support_messages').select(['user_id', 'closed_at']).where('id', '=', id).forUpdate().executeTakeFirst();
      if (!message) throw new Problem(404, 'message_not_found', 'Message introuvable.');
      if (message.closed_at) throw new Problem(409, 'already_handled', 'Ce message est déjà classé.');
      if (dto.reply && !message.user_id) throw new Problem(400, 'visitor_message', 'Cette personne a écrit sans compte : répondez-lui par e-mail, puis classez le message.');
      const now = new Date();
      await trx.updateTable('support_messages').set({ reply: dto.reply ?? null, replied_at: dto.reply ? now : null, handled_by: admin.id, closed_at: now }).where('id', '=', id).execute();
      if (dto.reply) {
        // Un seul avis à la fois : le précédent est remplacé.
        await trx.deleteFrom('notifications').where('user_id', '=', message.user_id!).where('kind', '=', 'support_reply').execute();
        await trx.insertInto('notifications').values({ user_id: message.user_id!, kind: 'support_reply' }).execute();
      }
      await trx.insertInto('audit_logs').values({ actor_user_id: admin.id, action: dto.reply ? 'support.reply' : 'support.close', target_type: 'support_message', target_id: id }).execute();
    });
  }
}
