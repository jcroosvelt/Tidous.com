import { durationLabel, accessLabel, statusLabel, type Video } from '../lib/video';
import { tr } from '../lib/i18n';
import { go } from '../lib/router';
import { useState } from 'preact/hooks';
import { Icon, NoImage, Tile } from '../ui/ui';

export function Thumbnail({ url }: { url: string | null }) {
  const [broken, setBroken] = useState(false);
  return (
    <span class="thumb">
      {url && !broken ? <img src={url} alt="" loading="lazy" onError={() => setBroken(true)} /> : <NoImage icon={broken ? 'broken_image_outlined' : 'hourglass_empty'} />}
    </span>
  );
}

export function VideoTile({ video, showStatus }: { video: Video; showStatus?: boolean }) {
  const parts = [showStatus ? statusLabel(video) : `@${video.author}`, video.isStory && tr('Story'), video.kind === 'photo' ? tr('Photo') : durationLabel(video), video.access !== 'free' && accessLabel(video)];
  return (
    <Tile
      class="video-tile"
      onClick={() => go(`/video/${video.id}`)}
      leading={<Thumbnail url={video.thumbnailUrl} />}
      title={<span class="ellipsis" style={{ display: 'block' }}>{video.groupCount > 1 ? `${video.title} (+${video.groupCount - 1})` : video.title}</span>}
      subtitle={<span class={showStatus && video.status !== 'published' ? 'tile-subtitle pending' : 'tile-subtitle'}>{parts.filter(Boolean).join(' • ')}</span>}
      trailing={video.locked && <Icon name="lock_outline" size={18} color="var(--pink)" />}
    />
  );
}
