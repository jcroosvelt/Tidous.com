/** Domaine du site. Les créateurs ont leur espace à « pseudo.tidous.com » : c'est le même site. */
export const siteDomain = 'tidous.com';

export const onSiteDomain = (host: string) => host === siteDomain || host.endsWith(`.${siteDomain}`);

/** L'espace d'un créateur. La messagerie ne s'y ouvre pas : sa clé reste dans le navigateur à une seule adresse. */
export const inCreatorSpace = (host: string) => host.endsWith(`.${siteDomain}`) && host !== `www.${siteDomain}`;

/** Nom de domaine personnel d'un créateur : il renvoie vers son espace sur le site. */
export const isOwnDomain = (host: string) => !onSiteDomain(host) && !['localhost', '127.0.0.1'].includes(host) && !host.endsWith('.vercel.app');
