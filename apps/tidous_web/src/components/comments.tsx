import { useRef, useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { go } from '../lib/router';
import { Avatar, Button, Icon, IconButton, Menu, Modal, Spinner, Tile, toast, type MenuItem } from '../ui/ui';

type Comment = { id: string; parentId: string | null; authorId: string; author: string; body: string; likes: number; liked: boolean; edited: boolean; mine: boolean; canDelete: boolean; createdAt: string };

export const commentReasons: Record<string, string> = { minor: 'Concerne une personne mineure', harassment: 'Insulte ou harcèlement', violence: 'Menace ou violence', spam: 'Spam ou arnaque', other: 'Autre problème' };

/** Commentaires avec réponses, « j'aime », modification, signalement et blocage. */
export function Comments({ videoId, signedIn, locked, owner, open }: { videoId: string; signedIn: boolean; locked: boolean; owner: boolean; open?: boolean }) {
  const [sort, setSort] = useState<'recent' | 'top'>('recent');
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [editing, setEditing] = useState<Comment | null>(null);
  // Replié, seul le dernier commentaire est montré.
  // Dans la feuille d'un reel, tous les commentaires sont là d'emblée.
  const [expanded, setExpanded] = useState(!!open);
  const [reporting, setReporting] = useState<Comment | null>(null);
  const [text, setText] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const limit = useRef(50);
  const query = useQuery(`comments:${videoId}:${sort}`, () => api<{ enabled?: boolean; total: number; more: boolean; items: Comment[] }>('GET', `/v1/videos/${videoId}/comments?sort=${sort}${limit.current > 50 ? `&limit=${limit.current}` : ''}`));
  const enabled = query.data?.enabled ?? true;
  const items = query.data?.items;

  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
      invalidate(`comments:${videoId}:`);
      return true;
    } catch (error) {
      toast(errorMessage(error));
      return false;
    }
  };
  const compose = (next: { replyTo?: Comment; editing?: Comment } = {}) => {
    setReplyTo(next.replyTo ?? null);
    setEditing(next.editing ?? null);
    setText(next.editing?.body ?? '');
    if (next.replyTo || next.editing) setTimeout(() => input.current?.focus());
  };
  const send = async () => {
    const body = text.trim();
    if (!body) return;
    if (replyTo || editing) setExpanded(true);
    const sent = await run(() => (editing ? api('PUT', `/v1/comments/${editing.id}`, { body }) : api('POST', `/v1/videos/${videoId}/comments`, { body, parentId: replyTo?.id })));
    if (sent) compose();
  };

  const options = (c: Comment): MenuItem[] => [
    { label: tr('Copier'), onSelect: () => void navigator.clipboard.writeText(c.body).then(() => toast(tr('Commentaire copié.'))) },
    ...(c.mine ? [{ label: tr('Modifier'), onSelect: () => compose({ editing: c }) }] : []),
    ...(c.canDelete ? [{ label: tr('Supprimer'), onSelect: () => void run(() => api('DELETE', `/v1/comments/${c.id}`)) }] : []),
    ...(signedIn && !c.mine
      ? [
          { label: tr('Signaler'), onSelect: () => setReporting(c) },
          {
            label: tr('Bloquer @{0}', [c.author]),
            onSelect: () => void run(() => api('PUT', `/v1/users/${c.authorId}/block`)).then((done) => done && toast(tr('@{0} est bloqué : vous ne verrez plus ses messages.', [c.author]))),
          },
        ]
      : []),
  ];

  const tile = (c: Comment) => (
    <div key={c.id} class={c.parentId ? 'comment reply' : 'comment'}>
      <Avatar name={c.author} username={c.author} radius={c.parentId ? 12 : 16} />
      <div class="text">
        <small>{`@${c.author}${c.edited ? ' • modifié' : ''}`}</small>
        <p>{c.body}</p>
        <button type="button" class={c.liked ? 'liked' : ''} disabled={!signedIn} aria-label={tr('Aimer le commentaire')} aria-pressed={c.liked} onClick={() => void run(() => api('PUT', `/v1/comments/${c.id}/like`, { liked: !c.liked }))}>
          <Icon name={c.liked ? 'favorite' : 'favorite_border'} size={16} />
          {c.likes}
        </button>
        {signedIn && !locked && (
          <button type="button" onClick={() => compose({ replyTo: c })}>
            {tr('Répondre')}
          </button>
        )}
      </div>
      <Menu label={tr('Options du commentaire')} trigger={<Icon name="more_vert" size={20} />} items={options(c)} />
    </div>
  );

  const top = items?.filter((c) => !c.parentId) ?? [];
  const latest = top.reduce<Comment | null>((last, c) => (!last || c.createdAt > last.createdAt ? c : last), null);

  return (
    <section class="comments">
      <div class="section-head">
        <h2>{tr('Commentaires') + (query.data ? ` (${query.data.total ?? query.data.items.length})` : '')}</h2>
        <Menu
          label={tr('Options des commentaires')}
          trigger={<Icon name="tune" />}
          items={[
            ...(['recent', 'top'] as const).map((value) => ({
              label: value === 'recent' ? tr('Les plus récents') : tr('Les plus aimés'),
              checked: sort === value,
              onSelect: () => {
                setSort(value);
                setExpanded(true);
              },
            })),
            ...(owner ? [{ label: enabled ? tr('Fermer les commentaires') : tr('Ouvrir les commentaires'), onSelect: () => void run(() => api('PUT', `/v1/videos/${videoId}/comments-enabled`, { enabled: !enabled })) }] : []),
          ]}
        />
      </div>
      {(replyTo || editing) && (
        <span class="input-chip">
          {editing ? tr('Modification de votre commentaire') : tr('Réponse à @{0}', [replyTo!.author])}
          <IconButton icon="close" size={18} label={tr('Annuler')} onClick={() => compose()} />
        </span>
      )}
      {!enabled && <p class="muted">{tr('Les commentaires sont fermés.')}</p>}
      {!signedIn ? (
        <Button variant="text" onClick={() => go('/connexion')}>
          {tr('Connectez-vous pour commenter')}
        </Button>
      ) : (
        !locked &&
        (enabled || editing) && (
          <form
            class="composer"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <textarea
              ref={input}
              rows={1}
              maxLength={1000}
              placeholder={tr('Ajouter un commentaire')}
              aria-label={tr('Ajouter un commentaire')}
              value={text}
              onInput={(e) => setText(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <IconButton icon="send" label={tr('Envoyer le commentaire')} onClick={() => void send()} />
          </form>
        )
      )}
      {!items && query.loading && <Spinner />}
      {!items && !!query.error && <p>{errorMessage(query.error)}</p>}
      {items && (
        <>
          {items.length === 0 && enabled && <p class="muted">{tr('Aucun commentaire.')}</p>}
          {/* Chaque commentaire est suivi de ses réponses, les plus anciennes d'abord. */}
          {expanded ? top.flatMap((c) => [tile(c), ...[...items].reverse().filter((r) => r.parentId === c.id).map(tile)]) : latest && tile(latest)}
          {expanded && query.data?.more && (
            <Button
              variant="text"
              style={{ alignSelf: 'flex-start' }}
              onClick={() => {
                limit.current += 50;
                invalidate(`comments:${videoId}:${sort}`);
              }}
            >
              {tr('Voir plus de commentaires')}
            </Button>
          )}
          {items.length > 1 && !open && (
            <Button variant="text" style={{ alignSelf: 'flex-start' }} onClick={() => setExpanded(!expanded)}>
              {expanded ? tr('Voir moins') : tr('Voir plus')}
            </Button>
          )}
        </>
      )}
      {reporting && (
        <Modal label={tr('Signaler ce commentaire')} onClose={() => setReporting(null)}>
          <h3 style={{ textAlign: 'center', fontSize: '18px', fontWeight: 800 }}>{tr('Signaler ce commentaire')}</h3>
          {Object.entries(commentReasons).map(([key, label]) => (
            <Tile
              key={key}
              title={tr(label)}
              onClick={() => {
                const comment = reporting;
                setReporting(null);
                void run(() => api('POST', `/v1/comments/${comment.id}/reports`, { reason: key })).then((done) => done && toast(tr('Signalement envoyé. Merci.')));
              }}
            />
          ))}
        </Modal>
      )}
    </section>
  );
}
