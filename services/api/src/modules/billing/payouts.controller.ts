import { Trim } from '../../common/input.js';
import { Body, Controller, Get, HttpCode, Inject, Post, Put } from '@nestjs/common';
import { sql } from 'kysely';
import { IsIn, IsInt, IsString, Length, Matches, MaxLength, Min, ValidateIf } from 'class-validator';
import { CurrentUser, Roles, Sensitive, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { requireCreator } from '../performers/creator.js';
import { DB, type Db, type PayoutMethod } from '../../database/db.js';

const METHODS: PayoutMethod[] = ['moncash', 'natcash', 'bank', 'western_union', 'other'];
const LABELS: Record<PayoutMethod, string> = { moncash: 'MonCash', natcash: 'NatCash', bank: 'Banque', western_union: 'Western Union', other: 'Autre' };
const isMobile = (method: PayoutMethod) => method === 'moncash' || method === 'natcash';

export class PayoutDto {
  @IsString() username: string;
  /** Mois de clôture de la période, « AAAA-MM ». */
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) period: string;
  @IsIn(METHODS) method: PayoutMethod;
  /** Numéro de la transaction faite hors de l'application. */
  @Trim() @IsString() @Length(3, 80) reference: string;
  /** Ce que l'administrateur avait sous les yeux en payant. */
  @IsInt() @Min(1) netUsd: number;
  @IsString() @MaxLength(400) destination: string;
}

export class PayoutAccountDto {
  @IsIn(METHODS) method: PayoutMethod;
  @Trim() @IsString() @Length(2, 80) holderName: string;
  /** Téléphone, numéro de compte ou identifiant, selon le moyen. */
  @Trim() @IsString() @Length(3, 80) number: string;
  /** Banque, ville et pays, ou nom du service. Inutile pour MonCash et NatCash. */
  @ValidateIf((o) => !isMobile(o.method)) @Trim() @IsString() @Length(2, 80) detail?: string;
}

/** « MonCash · Jean Test · 37123456 » */
const describeAccount = (method: PayoutMethod, name: string, number: string, detail: string | null) =>
  [LABELS[method], detail, name, number].filter(Boolean).join(' · ');

/**
 * La période d'un mois va du 25 du mois précédent au 24 inclus (heure d'Haïti) ; elle se paie du 25
 * au 5 du mois suivant. Le serveur n'envoie aucun argent : l'administrateur paie puis l'enregistre ici.
 */
const lines = sql`
  WITH sales AS (
    SELECT creator_id, date_trunc('month', ((created_at AT TIME ZONE 'America/Port-au-Prince')::date - 24) + interval '1 month')::date AS period,
           entry_type, amount_usd
    FROM creator_ledger_entries
  ), due AS (
    SELECT creator_id, period, count(*) FILTER (WHERE entry_type = 'sale')::int AS sales,
           coalesce(sum(amount_usd) FILTER (WHERE entry_type = 'sale'), 0)::int AS gross,
           coalesce(-sum(amount_usd) FILTER (WHERE entry_type = 'commission'), 0)::int AS commission,
           coalesce(-sum(amount_usd) FILTER (WHERE entry_type IN ('refund','commission_refund')), 0)::int AS refunded
    FROM sales GROUP BY creator_id, period
  )
  SELECT p.username, p.display_name, to_char(d.period, 'YYYY-MM') AS period,
         coalesce(x.sales, d.sales) AS sales, coalesce(x.gross_usd, d.gross) AS gross, coalesce(x.commission_usd, d.commission) AS commission,
         d.gross - d.commission AS earned, d.refunded, x.net_usd AS paid_net, x.net_htg AS paid_htg, s.htg_per_usd AS rate,
         CASE WHEN x.id IS NOT NULL THEN 'paid'
              WHEN today.date < d.period + 24 THEN 'open'
              WHEN today.date <= (d.period + interval '1 month')::date + 4 THEN 'due'
              ELSE 'late' END AS status,
         x.method, x.reference, x.paid_at, d.creator_id, x.destination,
         a.method AS account_method, a.holder_name, a.account_number, a.detail,
         coalesce(a.updated_at > now() - interval '7 days', false) AS account_recent
  FROM due d
  JOIN creator_accounts c ON c.id = d.creator_id
  JOIN user_profiles p ON p.user_id = c.user_id
  CROSS JOIN platform_settings s
  CROSS JOIN (SELECT (now() AT TIME ZONE 'America/Port-au-Prince')::date AS date) today
  LEFT JOIN creator_payouts x ON x.creator_id = d.creator_id AND x.period = d.period
  LEFT JOIN creator_payout_accounts a ON a.creator_id = d.creator_id`;

interface Line {
  username: string; display_name: string; period: string; sales: number; gross: number; commission: number; earned: number; refunded: number;
  paid_net: number | null; paid_htg: string | null; rate: string | null; status: 'open' | 'due' | 'late' | 'paid'; method: PayoutMethod | null; reference: string | null; paid_at: Date | null; creator_id: string;
  destination: string | null; account_method: PayoutMethod | null; holder_name: string | null; account_number: string | null; detail: string | null; account_recent: boolean;
}

function looksLikeCard(value: string) {
  if (!/^\d{13,19}$/.test(value)) return false;
  const sum = [...value].reverse().reduce((total, digit, i) => total + (i % 2 ? [0, 2, 4, 6, 8, 1, 3, 5, 7, 9][Number(digit)]! : Number(digit)), 0);
  return sum % 10 === 0;
}

/**
 * Les lignes à payer ou payées. Un remboursement se retient sur la plus ancienne période non payée,
 * sinon sur les ventes suivantes : une période déjà payée ne change jamais.
 */
export async function payoutLines(db: Db, creatorUser?: string) {
  // Toutes les périodes sont lues : une coupe fausserait les retenues.
  const { rows } = await sql<Line>`${lines} ${creatorUser ? sql`WHERE c.user_id = ${creatorUser}` : sql``} ORDER BY d.period, p.username`.execute(db);
  const debt = new Map<string, number>();
  for (const r of rows) debt.set(r.creator_id, (debt.get(r.creator_id) ?? 0) + r.refunded - (r.paid_net === null ? 0 : r.earned - r.paid_net));
  return rows.map((r) => {
    const paid = r.paid_net !== null;
    const taken = paid ? r.earned - r.paid_net! : Math.min(debt.get(r.creator_id)!, r.earned);
    if (!paid) debt.set(r.creator_id, debt.get(r.creator_id)! - taken);
    const net = r.earned - taken;
    const htg = paid ? r.paid_htg : r.rate === null ? null : Math.round(net * Number(r.rate));
    const status = !paid && net === 0 && r.status !== 'open' ? 'offset' as const : r.status;
    return {
      creatorId: r.creator_id, username: r.username, displayName: r.display_name, period: r.period, sales: r.sales, grossUsd: r.gross, commissionUsd: r.commission,
      deductedUsd: taken, netUsd: net, netHtg: htg === null ? null : Number(htg), status, method: r.method, reference: r.reference, paidAt: r.paid_at,
      accountMethod: r.account_method,
      // Un compte tout juste changé se vérifie auprès du créateur avant de payer.
      accountChanged: !paid && r.account_recent,
      destination: paid ? r.destination || null : r.account_method && describeAccount(r.account_method, r.holder_name!, r.account_number!, r.detail),
    };
  }).reverse();
}

const item = (line: Awaited<ReturnType<typeof payoutLines>>[number]) => ({ ...line, creatorId: undefined });

@Controller({ version: '1' })
export class PayoutsController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Roles('admin') @Get('admin/payouts')
  async list() {
    return { items: (await payoutLines(this.db)).slice(0, 500).map(item) };
  }

  @Get('creator/payout-account')
  async account(@CurrentUser() user: AuthUser) {
    const row = await this.db.selectFrom('creator_payout_accounts').innerJoin('creator_accounts', 'creator_accounts.id', 'creator_payout_accounts.creator_id')
      .select(['method', 'holder_name', 'account_number', 'detail']).where('user_id', '=', user.id).executeTakeFirst();
    return { account: row ? { method: row.method, holderName: row.holder_name, number: row.account_number, detail: row.detail } : null };
  }

  @Sensitive() @Put('creator/payout-account') @HttpCode(204)
  async setAccount(@CurrentUser() user: AuthUser, @Body() dto: PayoutAccountDto) {
    await requireCreator(this.db, user.id);
    const mobile = isMobile(dto.method);
    const number = dto.method === 'other' ? dto.number.trim() : dto.number.replace(/[\s-]/g, '');
    // MonCash, NatCash : téléphone haïtien ; Western Union : téléphone ; banque : numéro de compte ; autre : libre.
    const format = { moncash: /^(\+?509)?\d{8}$/, natcash: /^(\+?509)?\d{8}$/, western_union: /^\+?\d{8,15}$/, bank: /^[A-Za-z0-9]{5,34}$/, other: /^.{3,80}$/ }[dto.method];
    if (!format.test(number)) throw new Problem(400, 'account_number_invalid', 'Numéro de compte invalide.');
    // Un numéro de carte (13 à 19 chiffres qui passent la clé de Luhn) n'est jamais enregistré.
    if ((dto.method === 'bank' || dto.method === 'other') && looksLikeCard(number.replace(/[\s-]/g, ''))) throw new Problem(400, 'card_refused', 'N’indiquez pas un numéro de carte, mais un numéro de compte bancaire.');
    await this.db.insertInto('creator_accounts').values({ user_id: user.id }).onConflict((c) => c.column('user_id').doNothing()).execute();
    const { id } = await this.db.selectFrom('creator_accounts').select('id').where('user_id', '=', user.id).executeTakeFirstOrThrow();
    const values = { method: dto.method, holder_name: dto.holderName.trim(), account_number: number, detail: mobile ? null : dto.detail!.trim(), updated_at: new Date() };
    await this.db.insertInto('creator_payout_accounts').values({ creator_id: id, ...values }).onConflict((c) => c.column('creator_id').doUpdateSet(values)).execute();
    // Le numéro n'est pas recopié dans le journal.
    await this.db.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'payout.account', target_type: 'creator', target_id: id, metadata_json: JSON.stringify({ method: dto.method }) }).execute();
  }

  /** Les revenus du créateur connecté, et seulement les siens. */
  @Get('creator/earnings')
  async mine(@CurrentUser() user: AuthUser) {
    return { items: (await payoutLines(this.db, user.id)).slice(0, 120).map(item) };
  }

  @Sensitive() @Roles('admin') @Post('admin/payouts') @HttpCode(204)
  async pay(@CurrentUser() user: AuthUser, @Body() dto: PayoutDto) {
    const line = (await payoutLines(this.db)).find((l) => l.username === dto.username.toLowerCase() && l.period === dto.period);
    if (!line) throw new Problem(404, 'payout_not_found', 'Rien à payer pour ce créateur sur cette période.');
    if (line.status === 'paid') throw new Problem(409, 'already_paid', 'Cette période est déjà payée.');
    if (line.status === 'open') throw new Problem(409, 'period_open', 'Cette période se paie à partir du 25.');
    if (line.status === 'offset') throw new Problem(404, 'payout_not_found', 'Rien à payer pour ce créateur sur cette période.');
    if (dto.netUsd !== line.netUsd || dto.destination !== (line.destination ?? '')) throw new Problem(409, 'payout_changed', 'Le montant ou le compte a changé. Actualisez avant d’enregistrer.');
    const inserted = await this.db.insertInto('creator_payouts').values({
      creator_id: line.creatorId, period: `${line.period}-01`, sales: line.sales, gross_usd: line.grossUsd, commission_usd: line.commissionUsd, net_usd: line.netUsd,
      net_htg: line.netHtg, method: dto.method, reference: dto.reference.trim(), paid_by: user.id,
      destination: line.destination ?? '',
    }).onConflict((c) => c.columns(['creator_id', 'period']).doNothing()).executeTakeFirst();
    if (!inserted.numInsertedOrUpdatedRows) throw new Problem(409, 'already_paid', 'Cette période est déjà payée.');
    await this.db.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'payout.record', target_type: 'creator', target_id: line.creatorId, metadata_json: JSON.stringify({ ...dto, netUsd: line.netUsd }) }).execute();
  }
}
