/** Majeur à la date donnée (calcul en UTC). Ne remplace pas une vérification d'identité. */
export function isAdult(dateOfBirth: string, today = new Date()): boolean {
  const [y, m, d] = dateOfBirth.split('-').map(Number);
  const eighteenth = Date.UTC(y + 18, m - 1, d);
  return eighteenth <= Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
}
