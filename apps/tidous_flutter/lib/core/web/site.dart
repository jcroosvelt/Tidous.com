/// Domaine du site. Les créateurs ont leur espace à « pseudo.tidous.com » : c'est le même site.
const siteDomain = 'tidous.com';

bool onSiteDomain(String host) => host == siteDomain || host.endsWith('.$siteDomain');

/// Adresse principale quand la page est dans l'espace d'un créateur, sinon null. La messagerie s'y ouvre :
/// sa clé reste dans le navigateur à une seule adresse.
Uri? mainSiteFor(Uri page) =>
    page.host.endsWith('.$siteDomain') && page.host != 'www.$siteDomain' ? Uri(scheme: page.scheme, host: siteDomain, port: page.hasPort ? page.port : null, path: '/') : null;
