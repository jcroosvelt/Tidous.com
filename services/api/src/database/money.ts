import { sql, type RawBuilder } from 'kysely';

/** Prix en gourdes : le montant fixé, sinon les dollars au taux du jour, arrondis à la gourde. */
export const gourdes = (htg: string, usd: string): RawBuilder<string | null> =>
  sql<string | null>`COALESCE(${sql.ref(htg)}, round(${sql.ref(usd)} * (SELECT htg_per_usd FROM platform_settings) / 100) * 100)`;
