import { useEffect, useRef, useState } from 'preact/hooks';
import { tr } from '../lib/i18n';
import { isPicture, useSource } from '../lib/media';
import { invalidate } from '../lib/query';
import { back } from '../lib/router';
import { useStories, useVideo, type Video } from '../lib/video';
import { VideoReportSheet } from '../components/report';
import { Avatar, Center, Icon, IconButton, Spinner, Mark } from '../ui/ui';

/** Lecture plein écran des stories d'un auteur. */
export function StoryPage({ author }: { author: string }) {
  const query = useStories(true);
  // La liste est figée à l'ouverture : elle ne doit pas bouger pendant la lecture.
  const frozen = useRef<Video[]>(undefined);
  frozen.current ??= query.data?.get(author);
  const stories = frozen.current;
  const [index, setIndex] = useState(0);
  const [reporting, setReporting] = useState(false);
  const close = () => {
    invalidate('stories');
    back();
  };
  const move = (step: number) => {
    const next = index + step;
    if (next < 0) return;
    if (next >= stories!.length) return close();
    setIndex(next);
  };

  if (!stories) {
    return (
      <div class="screen story-screen">
        <div class="story-head">
          <span style={{ flex: 1 }} />
          <IconButton icon="close" label={tr('Fermer')} onClick={close} />
        </div>
        <Center>{query.loading ? <Spinner /> : tr('Cette story n’est plus disponible.')}</Center>
      </div>
    );
  }
  const story = stories[index]!;
  return (
    <div class="screen story-screen">
      <div class="story-steps">
        {stories.map((s, i) => (
          <span key={s.id} class={i <= index ? 'done' : ''} />
        ))}
      </div>
      <div class="story-head">
        <Avatar name={story.author} username={story.author} />
        <strong>{`@${story.author}`}</strong>
        <IconButton icon="flag_outlined" label={tr('Signaler')} onClick={() => setReporting(true)} />
        <IconButton icon="close" label={tr('Fermer')} onClick={close} />
      </div>
      {/* Le tiers gauche revient en arrière, le reste avance. */}
      <div class="story-media" onClick={(e) => move(e.clientX < window.innerWidth / 3 ? -1 : 1)}>
        <Media key={story.id} id={story.id} paused={reporting} onDone={() => move(1)} />
      </div>
      {story.title && story.title !== 'Story' && <p class="story-title">{story.title}</p>}
      {reporting && <VideoReportSheet videoId={story.id} onClose={() => setReporting(false)} />}
    </div>
  );
}

function Media({ id, paused, onDone }: { id: string; paused: boolean; onDone: () => void }) {
  const query = useVideo(id);
  const story = query.data;
  const [muted, setMuted] = useState(true);
  const [broken, setBroken] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const url = story ? (story.playbackUrl ?? story.previewUrl) : null;
  const picture = !!url && (story!.kind === 'photo' || isPicture(url));
  const still = !!story && (picture || !url || broken);
  useSource(video, picture || broken ? null : url, () => setBroken(true));

  // Une photo, ou ce qui ne se lit pas, reste 6 s ; une vidéo dure jusqu'à sa fin.
  useEffect(() => {
    if (!still || paused) return;
    const timer = setTimeout(() => done.current(), 6000);
    return () => clearTimeout(timer);
  }, [still, paused]);
  useEffect(() => {
    if (paused) video.current?.pause();
    else void video.current?.play().catch(() => {});
  }, [paused, url]);

  if (!story) return query.error ? <Icon name="broken_image_outlined" size={64} /> : <Spinner />;
  return (
    <>
      {story.kind === 'photo' || picture ? (
        url ? <img src={url} alt={story.title} onError={() => setBroken(true)} /> : <Icon name="broken_image_outlined" size={64} />
      ) : url && !broken ? (
        <video ref={video} muted={muted} autoPlay playsInline disablePictureInPicture onEnded={() => done.current()} onError={() => setBroken(true)} />
      ) : (
        <Icon name="broken_image_outlined" size={64} />
      )}
      {story.locked && (
        <span class="story-chip">
          <Icon name="lock_outline" size={16} color="var(--pink)" />
          {tr('Aperçu : contenu réservé')}
        </span>
      )}
      {story.overlayAuthor && (
        <>
          <Mark />
          <span class="by">{`@${story.author}`}</span>
        </>
      )}
      {!still && url && (
        <IconButton
          class="story-sound"
          icon={muted ? 'volume_off' : 'volume_up'}
          label={tr('Son')}
          onClick={(e) => {
            e.stopPropagation();
            setMuted(!muted);
          }}
        />
      )}
    </>
  );
}
