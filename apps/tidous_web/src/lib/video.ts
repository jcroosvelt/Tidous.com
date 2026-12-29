import { api, mediaUrl } from './api';
import { clock, momentLabel } from './format';
import { tr } from './i18n';
import { useQuery } from './query';

export type Video = {
  id: string;
  title: string;
  description: string;
  status: string;
  author: string;
  kind: string;
  access: string;
  locked: boolean;
  isStory: boolean;
  seen: boolean;
  saved: boolean;
  mine: boolean;
  likes: number;
  dislikes: number;
  views: number;
  comments: number;
  myReaction: number;
  visibility: string;
  priceHtg: number | null;
  priceUsd: number | null;
  fixedPriceHtg: number | null;
  subscriptionHtg: number | null;
  subscriptionUsd: number | null;
  rejectionReason: string | null;
  durationMs: number;
  thumbnailUrl: string | null;
  playbackUrl: string | null;
  previewUrl: string | null;
  /** Vrai quand le logo et le pseudo ne sont pas incrustés dans la vidéo : le lecteur les affiche. */
  overlayAuthor?: boolean;
  /** Vidéo verticale courte. */
  short?: boolean;
  groupCount: number;
  group: { id: string; kind: string; thumbnailUrl: string | null }[];
  publishedAt?: string | null;
  /** Mise en ligne programmée, pas encore atteinte. */
  publishAt?: string | null;
  /** Seconde où reprendre la lecture ; 0 : au début. */
  resumeAt?: number;
};

/** Complète ce que le serveur omet et rend les adresses des médias utilisables. */
export function toVideo(json: Partial<Video> & { id: string }): Video {
  return {
    title: '', description: '', status: 'published', author: '', visibility: 'public',
    locked: false, isStory: false, seen: false, saved: false, mine: false,
    likes: 0, dislikes: 0, views: 0, comments: 0, myReaction: 0, durationMs: 0,
    priceHtg: null, priceUsd: null, fixedPriceHtg: null, subscriptionHtg: null, subscriptionUsd: null, rejectionReason: null,
    ...json,
    kind: json.kind ?? 'video',
    access: json.access ?? 'free',
    groupCount: json.groupCount ?? 1,
    group: (json.group ?? []).map((m) => ({ ...m, thumbnailUrl: mediaUrl(m.thumbnailUrl) })),
    thumbnailUrl: mediaUrl(json.thumbnailUrl),
    playbackUrl: mediaUrl(json.playbackUrl),
    previewUrl: mediaUrl(json.previewUrl),
  };
}

export const videoList = async (path: string): Promise<Video[]> => (await api<{ items: Video[] }>('GET', path)).items.map(toVideo);

export const useVideo = (id: string) => useQuery(`video:${id}`, async () => toVideo(await api<Video>('GET', `/v1/videos/${id}`)));
export const useFeed = () => useQuery('videos:feed', () => videoList('/v1/videos'));

/** Stories de moins de 24 h, groupées par auteur, de la plus ancienne à la plus récente. */
export const useStories = (signedIn: boolean) =>
  useQuery(signedIn ? 'stories' : null, async () => {
    const byAuthor = new Map<string, Video[]>();
    for (const story of await videoList('/v1/stories')) byAuthor.set(story.author, [story, ...(byAuthor.get(story.author) ?? [])]);
    return byAuthor;
  });

export const accessLabel = (v: Video) => (v.access === 'subscribers' ? tr('Abonnés') : v.access === 'paid' ? tr('Payant') : tr('Gratuit'));
export const durationLabel = (v: Video) => clock(v.durationMs / 1000);

export function statusLabel(v: Video): string {
  switch (v.status) {
    case 'processing': return tr('Traitement en cours');
    case 'in_review': return v.publishAt ? tr('Programmée le {0}', [momentLabel(v.publishAt)]) : tr('En attente de vérification');
    case 'published': return tr('Publiée');
    case 'rejected': return tr('Refusée');
    case 'failed': return tr('Échec du traitement');
    default: return tr('Retirée');
  }
}

/** Créateur : sa pièce a été validée. Les autres comptes regardent et commentent. */
export function useCreator(signedIn: boolean): boolean {
  const performers = useQuery(signedIn ? 'performers' : null, () => api<{ items: { isSelf?: boolean; status: string }[] }>('GET', '/v1/performers'));
  return performers.data?.items.some((p) => p.isSelf && p.status === 'verified') ?? false;
}

/** Ce que le serveur dit du visiteur et du site. */
export const useSite = () => useQuery('context', () => api<{ currency: string; googleClientId?: string }>('GET', '/v1/context')).data;

/** Devise décidée par le serveur d'après le pays de connexion. */
export function useCurrency(): string {
  return useSite()?.currency ?? 'USD';
}
