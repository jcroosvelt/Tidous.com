import { useEffect, useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { tr } from '../lib/i18n';
import { useQuery } from '../lib/query';
import { go } from '../lib/router';
import { toVideo, type Video } from '../lib/video';
import { NavBar } from '../components/nav';
import { More, ProfileGrid } from '../components/profile';
import { ReelIcon } from '../ui/reel-icons';
import { Avatar, Center, Spinner, Tile, toast } from '../ui/ui';

type Page = { items: Video[]; next: string | null };

const page = async (query: string): Promise<Page> => {
  const data = await api<{ items: Video[]; nextBefore: string | null }>('GET', `/v1/videos?limit=30&${query}`);
  return { items: data.items.map(toVideo), next: data.nextBefore };
};

export function ExplorePage({ signedIn }: { signedIn: boolean }) {
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [pill, setPill] = useState<'trending' | 'new'>('trending');
  // On attend la fin de la frappe avant d'interroger le serveur.
  useEffect(() => {
    const timer = setTimeout(() => setQ(typed.trim()), 350);
    return () => clearTimeout(timer);
  }, [typed]);
  const creators = useQuery(q ? `creators:${q}` : null, () => api<{ items: { username: string; displayName: string }[] }>('GET', `/v1/creators?q=${encodeURIComponent(q)}`));
  const trending = useQuery('videos:trending', () => page('trending=true'));
  // Sans vue depuis une semaine, il n'y a pas de tendance : les nouveautés prennent la place.
  const recent = pill === 'new' || trending.data?.items.length === 0;
  const filter = q ? `q=${encodeURIComponent(q)}` : '';
  const found = useQuery(q || recent ? `videos:explore:${filter}` : null, () => page(filter));
  const query = q || recent ? found : trending;

  const [more, setMore] = useState<{ of: unknown; items: Video[]; next: string | null } | null>(null);
  // Une autre recherche ou une relecture rend les pages suivantes caduques.
  const extra = more && more.of === query.data ? more : null;
  const next = extra ? extra.next : (query.data?.next ?? null);
  const videos = [...(query.data?.items ?? []), ...(extra?.items ?? [])];
  const older = async () => {
    const data = await page(`${filter}&before=${encodeURIComponent(next!)}`).catch((error: unknown) => {
      toast(errorMessage(error));
      return null;
    });
    if (data) setMore({ of: query.data, items: [...(extra?.items ?? []), ...data.items], next: data.next });
  };

  const pillButton = (label: string, selected: boolean, onClick: () => void) => (
    <button type="button" aria-pressed={selected} onClick={onClick}>
      {label}
    </button>
  );
  const people = q ? (creators.data?.items ?? []) : [];

  return (
    <div class="screen">
      <main class="explore">
        <label class="search-pill">
          <ReelIcon name="search" size={22} />
          <input type="search" maxLength={60} placeholder={tr('Rechercher une vidéo ou un créateur')} aria-label={tr('Rechercher une vidéo ou un créateur')} value={typed} onInput={(e) => setTyped(e.currentTarget.value)} />
        </label>
        {!q && (
          <div class="pills">
            {pillButton(tr('Tendances'), !recent, () => setPill('trending'))}
            {pillButton(tr('Nouveautés'), recent, () => setPill('new'))}
            {pillButton(tr('En direct'), false, () => go('/direct'))}
          </div>
        )}
        {people.map((c) => (
          <Tile key={c.username} class="person" leading={<Avatar name={c.displayName} username={c.username} />} title={c.displayName} subtitle={`@${c.username}`} onClick={() => go(`/c/${c.username}`)} />
        ))}
        {query.data ? (
          videos.length === 0 ? (
            people.length === 0 && <Center>{q ? tr('Aucun résultat.') : tr('Aucune publication pour le moment.')}</Center>
          ) : (
            <>
              <ProfileGrid videos={videos} />
              {next && (q || recent) && <More onMore={older} />}
            </>
          )
        ) : (
          <Center>{query.error ? errorMessage(query.error) : <Spinner />}</Center>
        )}
      </main>
      <NavBar current="/explorer" signedIn={signedIn} />
    </div>
  );
}
