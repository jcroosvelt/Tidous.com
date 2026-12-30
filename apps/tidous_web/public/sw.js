// Notifications du site : affiche l'avis reçu et ouvre sa page quand on le touche. Rien n'est mis en cache.
const ORDERS = ['request', 'quote', 'request_paid', 'request_declined', 'delivered'];

function page({ kind, actor, videoId } = {}) {
  const name = encodeURIComponent(actor ?? '');
  if (kind === 'message') return '/messages';
  if (kind === 'call') return '/appels';
  if (kind === 'follow' && actor) return `/c/${name}`;
  if (kind === 'support_reply') return '/contact';
  if (kind === 'app_update') return '/installer';
  if (kind === 'new_story' && actor) return `/stories/${name}`;
  if (kind === 'live') return '/direct';
  if (kind === 'renewed' || kind === 'renewal_failed') return '/achats';
  if (kind === 'server_error') return '/moderation';
  if (kind === 'expiring') return actor ? `/c/${actor}` : '/abonnement';
  if (ORDERS.includes(kind)) return '/commandes';
  return videoId ? `/video/${encodeURIComponent(videoId)}` : '/notifications';
}

self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data.json();
  } catch {
    // Un envoi illisible affiche tout de même le nom du site : le navigateur l'exige.
  }
  event.waitUntil(self.registration.showNotification('Tidous', { body: message.body, tag: message.tag, data: message.data, icon: '/icons/Icon-192.png' }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const path = page(event.notification.data);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(([open]) => {
      if (!open) return self.clients.openWindow(`/#${path}`);
      open.postMessage({ open: path });
      return open.focus();
    }),
  );
});
