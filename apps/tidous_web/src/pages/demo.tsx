import { useState } from 'preact/hooks';
import { tr } from '../lib/i18n';
import type { IconName } from '../ui/icons';
import { Avatar, BackButton, Button, DemoArt, IconButton, toast } from '../ui/ui';
import type { DemoVideo } from './demo-data';

export function DemoPage({ video }: { video: DemoVideo }) {
  const [vote, setVote] = useState(0);
  const [followed, setFollowed] = useState(false);
  const [position, setPosition] = useState(23);
  const soon = () => toast(tr('Démonstration : disponible sur les vraies vidéos.'));
  const share = () => void navigator.clipboard.writeText(window.location.href).then(() => toast(tr('Lien copié.')));
  const action = (icon: IconName, label: string, text: string, onClick: () => void, active = false) => (
    <span class={active ? 'active' : ''}>
      <IconButton icon={icon} size={30} label={label} onClick={onClick} />
      {text}
    </span>
  );
  return (
    <DemoArt seed={video.id} class="demo-fill">
      <div class="demo-page" style={{ position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <BackButton />
          <span class="demo-badge">DÉMO</span>
        </div>
        <span style={{ flex: 1 }} />
        <div class="rail">
          {action('thumb_up', tr('J’aime'), '125 k', () => setVote(vote === 1 ? 0 : 1), vote === 1)}
          {action('thumb_down', tr('Je n’aime pas'), '5,2 k', () => setVote(vote === -1 ? 0 : -1), vote === -1)}
          {action('send', tr('Commentaires'), '1,8 k', soon)}
          {action('reply', tr('Partager'), tr('Partager'), share)}
          {action('flag_outlined', tr('Signaler'), tr('Signaler'), soon)}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Avatar name={video.author} />
          <strong class="ellipsis">{`@${video.author}`}</strong>
          <Button small style={{ background: '#fff', color: '#000', minHeight: '34px' }} onClick={() => setFollowed(!followed)}>
            {followed ? tr('Abonné') : tr('S’abonner')}
          </Button>
        </div>
        <p style={{ marginTop: '8px', whiteSpace: 'pre-line' }}>{`${video.title}\n#BonneVibe #Tidous`}</p>
        <input type="range" aria-label={tr('Position')} value={position} onInput={(e) => setPosition(Number(e.currentTarget.value))} />
        <span style={{ fontSize: '12px' }}>{`00:42 / ${video.duration}`}</span>
      </div>
    </DemoArt>
  );
}
