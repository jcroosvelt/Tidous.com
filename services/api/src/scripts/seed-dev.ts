// Compte d'essai pour le développement local seulement : node --env-file=.env dist/scripts/seed-dev.js
import { randomBytes } from 'node:crypto';

const { APP_ENV, DATABASE_URL = '', PORT = '3000' } = process.env;
const local = ['localhost', '127.0.0.1'].includes(URL.canParse(DATABASE_URL) ? new URL(DATABASE_URL).hostname : '');
if (APP_ENV !== 'local' || !local) throw new Error('Réservé au développement : APP_ENV=local et une base sur cette machine.');

const api = `http://localhost:${PORT}`;
// Le serveur vient peut-être de démarrer.
for (let tries = 0; !(await fetch(`${api}/health`).then((r) => r.ok, () => false)); tries++) {
  if (tries === 30) throw new Error(`Le serveur ne répond pas sur ${api}.`);
  await new Promise((done) => setTimeout(done, 1000));
}
const password = randomBytes(9).toString('base64url');
const response = await fetch(`${api}/v1/auth/register`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: 'essai@tidous.test', password, username: 'essai', displayName: 'Essai', dateOfBirth: '1990-01-01', acceptTerms: true, acceptAdultContent: true }),
});
if (response.status === 201) console.log(`Compte d'essai : essai@tidous.test / ${password}`);
else if (response.status === 409) console.log('Le compte essai@tidous.test existe déjà (mot de passe affiché à sa création).');
else throw new Error(`Création impossible : ${response.status} ${await response.text()}`);
