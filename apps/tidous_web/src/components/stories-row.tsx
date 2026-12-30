import { tr } from '../lib/i18n';
import { go } from '../lib/router';
import { useCreator, useStories, type Video } from '../lib/video';
import { ReelIcon } from '../ui/reel-icons';
import { Avatar } from '../ui/ui';

/** Les stories du jour, en haut de l'onglet Abonnements ; « Ma story » en premier pour un créateur. */
export function Stories() {
  const creator = useCreator(true);
  const byAuthor = useStories(true).data ?? new Map<string, Video[]>();
  if (!creator && byAuthor.size === 0) return null;
  return (
    <div class="stories">
      {creator && (
        <button type="button" class="story" aria-label={tr('Ajouter une story')} onClick={() => go('/publier?story=1')}>
          <span class="ring">
            <span class="add">
              <ReelIcon name="plus" size={22} />
            </span>
          </span>
          <span class="ellipsis">{tr('Ma story')}</span>
        </button>
      )}
      {[...byAuthor].map(([author, items]) => (
        <button type="button" key={author} class="story" aria-label={tr('Story de {0}', [author])} onClick={() => go(`/stories/${author}`)}>
          <span class={items.some((s) => !s.seen) ? 'ring unseen' : 'ring'}>
            <Avatar name={author} username={author} radius={26} />
          </span>
          <span class="ellipsis">{author}</span>
        </button>
      ))}
    </div>
  );
}
