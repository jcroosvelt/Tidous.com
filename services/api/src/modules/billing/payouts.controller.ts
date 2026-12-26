import { Body, Controller, Get, HttpCode, Inject, Post } from '@nestjs/common';
import { sql } from 'kysely';
import { IsIn, IsString, Length, Matches } from 'class-validator';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { DB, type Db, type PayoutMethod } from '../../database/db.js';

export class PayoutDto {
  @IsString() username: string;
  /** Mois de clôture de la période, « AAAA-MM ». */
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) period: string;
  @IsIn(['moncash', 'natcash', 'bank']) method: PayoutMethod;
  /** Numéro de la transaction faite hors de l'application. */
  @IsString() @Length(3, 80) reference: string;
}

/**
 * La période d'un mois va du 25 du mois précédent au 24 inclus (heure d'Haïti) ; elle se paie du 25
 * au 5 du mois suivant. Le serveur n'envoie aucun argent : l'administrateur paie puis l'enregistre ici.
 */
const lines = sql`
  WITH sales AS (
    SELECT coalesce(e.creator_id, v.creator_id) AS creator_id,
           date_trunc('month', ((e.created_at AT TIME ZONE 'America/Port-au-Prince')::date - 24) + interval '1 month')::date AS period,
           e.amount_usd, round(e.amount_usd * e.commission_bps / 10000.0)::int AS commission
    FROM entitlements e LEFT JOIN videos v ON v.id = e.video_id
    WHERE e.amount_usd IS NOT NULL AND e.kind IN ('creator', 'post')
  ), due AS (
    SELECT creator_id, period, count(*)::int AS sales, sum(amount_usd)::int AS gross, sum(commission)::int AS commission
    FROM sales GROUP BY creator_id, period
  )
  SELECT p.username, p.display_name, to_char(d.period, 'YYYY-MM') AS period,
         coalesce(x.sales, d.sales) AS sales, coalesce(x.gross_usd, d.gross) AS gross, coalesce(x.commission_usd, d.commission) AS commission,
         coalesce(x.net_usd, d.gross - d.commission) AS net,
         CASE WHEN x.id IS NOT NULL THEN x.net_htg ELSE round((d.gross - d.commission) * s.htg_per_usd)::bigint END AS net_htg,
         CASE WHEN x.id IS NOT NULL THEN 'paid'
              WHEN today.date < d.period + 24 THEN 'open'
              WHEN today.date <= (d.period + interval '1 month')::date + 4 THEN 'due'
              ELSE 'late' END AS status,
         x.method, x.reference, x.paid_at, d.creator_id
  FROM due d
  JOIN creator_accounts c ON c.id = d.creator_id
  JOIN user_profiles p ON p.user_id = c.user_id
  CROSS JOIN platform_settings s
  CROSS JOIN (SELECT (now() AT TIME ZONE 'America/Port-au-Prince')::date AS date) today
  LEFT JOIN creator_payouts x ON x.creator_id = d.creator_id AND x.period = d.period`;

interface Line {
  username: string; display_name: string; period: string; sales: number; gross: number; commission: number; net: number;
  net_htg: string | null; status: 'open' | 'due' | 'late' | 'paid'; method: PayoutMethod | null; reference: string | null; paid_at: Date | null; creator_id: string;
}

const item = (r: Line) => ({
  username: r.username, displayName: r.display_name, period: r.period, sales: r.sales, grossUsd: r.gross, commissionUsd: r.commission,
  netUsd: r.net, netHtg: r.net_htg === null ? null : Number(r.net_htg), status: r.status, method: r.method, reference: r.reference, paidAt: r.paid_at,
});

@Controller({ version: '1' })
export class PayoutsController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Roles('admin') @Get('admin/payouts')
  async list() {
    const { rows } = await sql<Line>`${lines} ORDER BY d.period DESC, p.username LIMIT 500`.execute(this.db);
    return { items: rows.map(item) };
  }

  /** Les revenus du créateur connecté, et seulement les siens. */
  @Get('creator/earnings')
  async mine(@CurrentUser() user: AuthUser) {
    const { rows } = await sql<Line>`${lines} WHERE c.user_id = ${user.id} ORDER BY d.period DESC LIMIT 120`.execute(this.db);
    return { items: rows.map(item) };
  }

  @Roles('admin') @Post('admin/payouts') @HttpCode(204)
  async pay(@CurrentUser() user: AuthUser, @Body() dto: PayoutDto) {
    const { rows } = await sql<Line>`${lines} WHERE p.username = ${dto.username.toLowerCase()} AND to_char(d.period, 'YYYY-MM') = ${dto.period}`.execute(this.db);
    const line = rows[0];
    if (!line) throw new Problem(404, 'payout_not_found', 'Rien à payer pour ce créateur sur cette période.');
    if (line.status === 'paid') throw new Problem(409, 'already_paid', 'Cette période est déjà payée.');
    if (line.status === 'open') throw new Problem(409, 'period_open', 'Cette période se paie à partir du 25.');
    const inserted = await this.db.insertInto('creator_payouts').values({
      creator_id: line.creator_id, period: `${line.period}-01`, sales: line.sales, gross_usd: line.gross, commission_usd: line.commission, net_usd: line.net,
      net_htg: line.net_htg === null ? null : Number(line.net_htg), method: dto.method, reference: dto.reference.trim(), paid_by: user.id,
    }).onConflict((c) => c.columns(['creator_id', 'period']).doNothing()).executeTakeFirst();
    if (!inserted.numInsertedOrUpdatedRows) throw new Problem(409, 'already_paid', 'Cette période est déjà payée.');
    await this.db.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'payout.record', target_type: 'creator', target_id: line.creator_id, metadata_json: JSON.stringify({ ...dto, netUsd: line.net }) }).execute();
  }
}
