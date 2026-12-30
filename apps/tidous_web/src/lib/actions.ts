import { checkout } from '../components/checkout';
import { api, ApiError, errorMessage, mediaUrl } from './api';
import { money } from './format';
import { tr } from './i18n';
import { go } from './router';
import type { Video } from './video';
import { toast } from '../ui/ui';

/** Le fichier est reçu par la page puis remis au navigateur, qui reste sur Tidous. */
async function saveFile(url: string, photo: boolean): Promise<void> {
  const response = await fetch(url);
  if (!response.ok) throw new ApiError(response.status, undefined, undefined);
  const link = URL.createObjectURL(new Blob([await response.arrayBuffer()], { type: photo ? 'image/jpeg' : 'video/mp4' }));
  const anchor = document.createElement('a');
  anchor.href = link;
  anchor.download = `tidous.${photo ? 'jpg' : 'mp4'}`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(link), 1000);
}

/** Un abonné télécharge ; les autres sont envoyés vers les offres. C'est le serveur qui décide. */
export async function downloadVideo(video: Video): Promise<void> {
  const photo = video.kind === 'photo';
  try {
    const { url } = await api<{ url: string }>('GET', `/v1/videos/${video.id}/download`);
    await saveFile(mediaUrl(url)!, photo);
    toast(tr('Enregistré sur votre appareil.'));
  } catch (error) {
    if (error instanceof ApiError && error.code === 'subscription_required') return go('/abonnement');
    toast(errorMessage(error));
  }
}

/** Copie un lien valable une heure. */
export async function shareVideo(video: Video): Promise<void> {
  try {
    const { token } = await api<{ token: string }>('POST', `/v1/videos/${video.id}/share`);
    await navigator.clipboard.writeText(`${window.location.origin}/#/p/${token}`);
    toast(tr('Lien copié, valable 1 heure.'));
  } catch (error) {
    toast(errorMessage(error));
  }
}

/** Achat à l'unité, ou abonnement au créateur, selon l'accès de la publication. */
export function buyVideo(video: Video, currency: string, onPaid: () => void): void {
  const sale = video.access === 'paid';
  checkout({
    title: sale ? video.title : tr('S’abonner à @{0}', [video.author]),
    price: sale ? money(video.priceHtg, video.priceUsd, currency) : money(video.subscriptionHtg, video.subscriptionUsd, currency),
    terms: sale ? tr('Accès à ce contenu, payé une fois.') : tr('Abonnement d’un mois.'),
    renews: !sale,
    item: sale ? { kind: 'post', videoId: video.id } : { kind: 'creator', creator: video.author },
    onPaid,
  });
}
