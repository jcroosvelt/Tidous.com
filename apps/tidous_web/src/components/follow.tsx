import { api, errorMessage } from '../lib/api';
import { money } from '../lib/format';
import { tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { go } from '../lib/router';
import { useCurrency } from '../lib/video';
import { Button, toast } from '../ui/ui';
import { checkout } from './checkout';

export type Channel = { username: string; displayName: string; bio?: string; followers: number; views: number; followed: boolean; self: boolean; subscribed?: boolean; subscriptionHtg: number | null; subscriptionUsd: number | null; pictures?: { avatar: boolean; banner: boolean }; publications: number; likes: number; following: number; joinedAt: string; verified: boolean };

export const useChannel = (username: string) => useQuery(`channel:${username}`, () => api<Channel>('GET', `/v1/creators/${encodeURIComponent(username)}`));

/** Un mois d'abonnement au créateur `username`. */
export const subscribeTo = (username: string, price: string) =>
  checkout({ title: tr('S’abonner à @{0}', [username]), price, terms: tr('Abonnement d’un mois.'), renews: true, item: { kind: 'creator', creator: username }, onPaid: () => invalidate('channel:') });

/** Suivre est gratuit, sauf si le créateur a fixé un abonnement : il faut alors être abonné. */
export function FollowButton({ username, signedIn }: { username: string; signedIn: boolean }) {
  const channel = useChannel(username).data;
  const currency = useCurrency();
  if (!channel || channel.self) return null;
  if (!channel.followed && !channel.subscribed && channel.subscriptionUsd != null) {
    const price = money(channel.subscriptionHtg, channel.subscriptionUsd, currency);
    return (
      <Button small onClick={() => (signedIn ? subscribeTo(username, price) : go('/connexion'))}>
        {tr('S’abonner')}
      </Button>
    );
  }
  const follow = async () => {
    if (!signedIn) return go('/connexion');
    try {
      await api(channel.followed ? 'DELETE' : 'PUT', `/v1/creators/${encodeURIComponent(username)}/follow`);
      invalidate(`channel:${username}`);
    } catch (error) {
      toast(errorMessage(error));
    }
  };
  return (
    <Button small style={channel.followed ? { background: '#ffffff3d' } : undefined} onClick={() => void follow()}>
      {channel.followed ? tr('Suivi') : tr('Suivre')}
    </Button>
  );
}
