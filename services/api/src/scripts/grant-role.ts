// Usage : node --env-file=.env dist/scripts/grant-role.js adresse@exemple.com admin
import pg from 'pg';

const [email, role] = process.argv.slice(2);
if (!email || !['moderator', 'admin'].includes(role ?? '') || !process.env.DATABASE_URL) throw new Error('Usage : grant-role <email> <moderator|admin>, avec DATABASE_URL');
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const result = await client.query('INSERT INTO user_roles (user_id, role_key) SELECT id, $2 FROM users WHERE lower(email) = lower($1) ON CONFLICT DO NOTHING', [email, role]);
await client.end();
console.log(result.rowCount ? 'Rôle ajouté.' : 'Rien à faire (compte inconnu ou rôle déjà présent).');
