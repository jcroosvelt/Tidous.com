import { createHash, createHmac, randomBytes } from 'node:crypto';

export const randomToken = () => randomBytes(32).toString('base64url');
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
/** Une adresse IP n'est jamais stockée en clair. */
export const hashIp = (ip: string, secret: string) => createHmac('sha256', secret).update(ip).digest('hex');
