import { durationLabel, accessLabel, statusLabel, type Video } from '../lib/video';
import { tr } from '../lib/i18n';
import { go } from '../lib/router';
import { useState } from 'preact/hooks';
import { DemoArt, Icon, Tile } from '../ui/ui';

export function Thumbnail({ url }: { url: string | null }) {
  const [broken, setBroken] = useState(false);
  return (
    <span class="thumb">
      {url && !broken ? <img src={url} alt="" loading="lazy" onError={() => setBroken(true)} /> : <DemoArt seed={3} icon={broken ? 'broken_image_outlined' : 'hourglass_empty'} />}
    </span>
  );
}

export function VideoTile({ video, showStatus, playlist }: { video: Video; showStatus?: boolean; playlist?: string }) {
  const parts = [showStatus ? statusLabel(video) : `@${video.author}`, video.isStory && tr('Story'), video.kind === 'photo' ? tr('Photo') : durationLabel(video), video.access !== 'free' && accessLabel(video)];
  return (
    <Tile
      class="video-tile"
      onClick={() => go(playlist ? `/video/${video.id}?liste=${playlist}` : `/video/${video.id}`)}
      leading={<Thumbnail url={video.thumbnailUrl} />}
      title={<span class="ellipsis" style={{ display: 'block' }}>{video.groupCount > 1 ? `${video.title} (+${video.groupCount - 1})` : video.title}</span>}
      subtitle={<span class={showStatus && video.status !== 'published' ? 'tile-subtitle pending' : 'tile-subtitle'}>{parts.filter(Boolean).join(' • ')}</span>}
      trailing={video.locked && <Icon name="lock_outline" size={18} color="var(--pink)" />}
    />
  );
}

/** Grande vignette avec le titre dessous, pour les grilles. */
export function VideoCard({ video }: { video: Video }) {
  return (
    <button type="button" class="video-card" onClick={() => go(`/video/${video.id}`)}>
      <span class="frame">
        <Thumbnail url={video.thumbnailUrl} />
        <span class="mark time">{video.kind === 'photo' ? (video.groupCount > 1 ? tr('{0} photos', [video.groupCount]) : tr('Photo')) : durationLabel(video)}</span>
        {video.locked && (
          <span class="mark lock">
            <Icon name="lock_outline" size={14} />
          </span>
        )}
      </span>
      <strong>{video.title}</strong>
      <small class="ellipsis">{[`@${video.author}`, video.access !== 'free' && accessLabel(video)].filter(Boolean).join(' • ')}</small>
    </button>
  );
}
