import { useEffect, useRef, useState } from 'preact/hooks';
import { api, errorMessage, sendFile } from '../lib/api';
import { isAdult, parseBirthDate, slashDate } from '../lib/format';
import { tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { shrink, tusUpload, videoSeconds, type Tus } from '../lib/upload';
import { back, go } from '../lib/router';
import { PriceFields, readPrices, type Prices } from '../components/price-fields';
import { scheduleDate, ScheduleFields } from '../components/schedule';
import { AppBar, BackButton, Button, Center, Check, Chips, Field, Icon, IconButton, Modal, Spinner, Switch, TextArea, Tile, toast } from '../ui/ui';

type Performer = { id: string; legalName: string; status: string; isSelf?: boolean };

export const usePerformers = () => useQuery('performers', () => api<{ items: Performer[] }>('GET', '/v1/performers'));

const types: Record<string, string> = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' };
const mimeOf = (file: File) => types[file.name.split('.').pop()!.toLowerCase()];

const MAX_MEDIA = 10;

/** Pourquoi ce fichier ne peut pas être publié, ou null. */
function problem(file: File): string | null {
  const mime = mimeOf(file);
  if (!mime || mime === 'application/pdf') return tr('{0} : formats acceptés JPG, PNG, MP4, MOV ou WebM.', [file.name]);
  const photo = mime.startsWith('image/');
  if (file.size > (photo ? 15 : 500) * 1024 * 1024) return tr('{0} : {1} Mo au maximum.', [file.name, photo ? 15 : 500]);
  return null;
}

/** Réserve un envoi puis transfère le fichier. Renvoie l'identifiant de l'envoi. */
export async function upload(kind: string, file: File, onProgress: (part: number) => void = () => {}): Promise<string> {
  // Les images sont réduites : envoi plus court, et l'hébergeur refuse les gros fichiers.
  const sent = mimeOf(file)?.startsWith('image/') ? await shrink(file, kind === 'identity' ? 2200 : 2048) : file;
  const mime = mimeOf(sent)!;
  const created = await api<{ id: string; uploadUrl?: string; tus?: Tus }>('POST', '/v1/uploads', { kind, mime, size: sent.size });
  if (!created.tus) {
    await sendFile(created.uploadUrl!, sent, onProgress);
    return created.id;
  }
  await tusUpload(created.tus, sent, mime, onProgress);
  // Le service vidéo peut mettre un instant à enregistrer l'arrivée du fichier.
  for (let attempt = 1; ; attempt++) {
    try {
      await api('POST', `/v1/uploads/${created.id}/complete`);
      return created.id;
    } catch (error) {
      if (attempt >= 4) throw error;
      await new Promise((done) => setTimeout(done, attempt * 1500));
    }
  }
}

/** Aperçu d'un fichier choisi : la photo, ou un pictogramme pour une vidéo. */
function MediaThumb({ file }: { file: File }) {
  const photo = mimeOf(file)?.startsWith('image/');
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!photo) return;
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file, photo]);
  return url ? (
    <img src={url} alt={file.name} />
  ) : (
    <span class="media-name">
      <Icon name={photo ? 'photo_outlined' : 'movie_outlined'} size={32} color="var(--pink)" />
      <span class="ellipsis">{file.name}</span>
    </span>
  );
}

/** Première étape : choisir ses photos et vidéos, puis « Continuer ». */
function Gallery({ initial, onContinue }: { initial: File[]; onContinue: (files: File[]) => void }) {
  const [files, setFiles] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const add = (picked: File[]) => {
    const next = [...files];
    let trouble: string | null = null;
    for (const file of picked) {
      const found = problem(file) ?? (next.length >= MAX_MEDIA ? tr('{0} éléments au maximum.', [MAX_MEDIA]) : null);
      if (found) trouble = found;
      else next.push(file);
    }
    setFiles(next);
    setError(trouble);
  };
  return (
    <main class="content screen watch">
      <div class="gallery">
        <button type="button" class="gallery-add" onClick={() => input.current!.click()}>
          <Icon name="add_photo_alternate_outlined" size={36} color="var(--pink)" />
          {tr('Photos et vidéos')}
        </button>
        {files.map((file, i) => (
          <button type="button" key={`${file.name}-${file.size}-${i}`} title={tr('Retirer {0}', [file.name])} aria-label={tr('Retirer {0}', [file.name])} onClick={() => setFiles(files.filter((_, at) => at !== i))}>
            <MediaThumb file={file} />
            <span class="rank">{i + 1}</span>
          </button>
        ))}
      </div>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept=".jpg,.jpeg,.png,.mp4,.mov,.webm"
        onChange={(e) => {
          add([...(e.currentTarget.files ?? [])]);
          e.currentTarget.value = '';
        }}
      />
      {error && <p class="error">{error}</p>}
      <Button block class="bottom" disabled={files.length === 0} onClick={() => onContinue(files)}>
        {files.length === 0 ? tr('Continuer') : `${tr('Continuer')} (${files.length})`}
      </Button>
    </main>
  );
}

/** Déclaration d'une personne filmée : identité et majorité. */
function PerformerSheet({ self, onClose }: { self: boolean; onClose: () => void }) {
  const [name, setName] = useState('');
  const [birth, setBirth] = useState('');
  const [identity, setIdentity] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const date = parseBirthDate(birth);
    const found =
      name.trim().length < 2
        ? tr('Indiquez le nom complet.')
        : !date
          ? tr('Date de naissance invalide (JJ/MM/AAAA).')
          : !isAdult(date, new Date())
            ? tr('Interdit : cette personne a moins de 18 ans.')
            : !identity
              ? tr('Joignez la pièce d’identité.')
              : null;
    if (found) return setError(found);
    setError(null);
    setBusy(true);
    try {
      const identityUploadId = await upload('identity', identity!);
      await api('POST', '/v1/performers', { legalName: name.trim(), dateOfBirth: date!.toISOString().slice(0, 10), identityUploadId, self });
      invalidate('performers');
      onClose();
    } catch (e) {
      setBusy(false);
      setError(errorMessage(e));
    }
  };
  const title = self ? tr('Ma pièce d’identité') : tr('Personne filmée');
  return (
    <Modal label={title} onClose={onClose}>
      <h3 style={{ fontSize: '20px', fontWeight: 800 }}>{title}</h3>
      <p class="muted">{self ? tr('Demandée une seule fois. Seul un administrateur la consulte pour vérifier votre âge.') : tr('Seul un administrateur consulte la pièce pour vérifier l’âge.')}</p>
      <Field label={tr('Nom complet (comme sur la pièce)')} maxLength={120} autoComplete="off" value={name} onInput={(e) => setName(e.currentTarget.value)} />
      <Field label={tr('Date de naissance')} helper={tr('JJ/MM/AAAA')} inputMode="numeric" autoComplete="off" maxLength={10} value={birth} onInput={(e) => setBirth(slashDate(e.currentTarget.value))} />
      <label class="file-pick">
        <Icon name={identity ? 'check_circle' : 'attach_file'} color={identity ? '#4ade80' : undefined} />
        <span class="ellipsis">{identity?.name ?? tr('Pièce d’identité')}</span>
        <input type="file" accept=".jpg,.jpeg,.png,.pdf" onChange={(e) => setIdentity(e.currentTarget.files?.[0] ?? null)} />
      </label>
      {error && <p class="error">{error}</p>}
      {busy && <Spinner />}
      <Button disabled={busy} onClick={() => void save()}>
        {busy ? tr('Envoi…') : self ? tr('Envoyer ma pièce') : tr('Ajouter cette personne')}
      </Button>
    </Modal>
  );
}

const statusOf = (status: string) => (status === 'verified' ? tr('Vérifiée') : status === 'rejected' ? tr('Refusée') : tr('Vérification en attente'));

/** Publication : la galerie, puis les détails. `request` est la livraison d'une commande privée, toujours en privé. */
export function PublishPage({ story, request }: { story: boolean; request: string | null }) {
  const performers = usePerformers();
  const all = performers.data?.items;
  const me = all?.find((p) => p.isSelf && p.status !== 'rejected');
  const [files, setFiles] = useState<File[]>([]);
  const [chosen, setChosen] = useState(false);
  const [sheet, setSheet] = useState<'self' | 'other' | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [hidden, setHidden] = useState(false);
  const [access, setAccess] = useState<'free' | 'subscribers' | 'paid'>('free');
  const [format, setFormat] = useState<'video' | 'reel'>('video');
  const [prices, setPrices] = useState<Prices>({ htg: '', usd: '' });
  const [nobody, setNobody] = useState(false);
  const [appears, setAppears] = useState(false);
  const [people, setPeople] = useState<string[]>([]);
  const [attest, setAttest] = useState(false);
  // Null : mise en ligne dès que possible.
  const [schedule, setSchedule] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState(0);
  const [progress, setProgress] = useState(0);
  // Après un échec, ce qui est déjà envoyé ou publié n'est pas refait.
  const done = useRef({ uploads: new Map<File, string>(), published: new Set<File>(), group: crypto.randomUUID() });
  const close = <IconButton icon="close" label={tr('Fermer')} onClick={back} />;

  if (!all) {
    return (
      <div class="screen">
        <AppBar leading={close} />
        <Center>{performers.error ? errorMessage(performers.error) : <Spinner />}</Center>
      </div>
    );
  }

  // Publier est réservé aux créateurs : sinon, on propose de le devenir.
  if (me?.status !== 'verified') {
    return (
      <div class="screen">
        <AppBar leading={close} title={tr('Devenir créateur')} />
        <main class="content watch">
          <p style={{ marginBottom: '16px' }}>{tr('Seuls les créateurs vérifiés peuvent publier et mettre des stories. Sans cela, vous pouvez regarder et commenter.')}</p>
          <div class="card">
            <Tile
              leading={<Icon name="badge_outlined" color="var(--pink)" />}
              title={me ? tr('Pièce en cours de vérification') : tr('Vérifiez votre identité')}
              subtitle={me ? tr('Vous n’aurez plus à l’envoyer.') : tr('Une seule fois, avec votre pièce d’identité.')}
              trailing={
                !me && (
                  <Button small onClick={() => setSheet('self')}>
                    {tr('Envoyer')}
                  </Button>
                )
              }
            />
          </div>
        </main>
        {sheet && <PerformerSheet self onClose={() => setSheet(null)} />}
      </div>
    );
  }

  const heading = story ? tr('Nouvelle story') : tr('Nouvelle publication');
  if (!chosen) {
    return (
      <div class="screen">
        <AppBar leading={close} title={heading} />
        <Gallery
          initial={files}
          onContinue={(next) => {
            setFiles(next);
            setChosen(true);
            setError(null);
          }}
        />
      </div>
    );
  }

  const others = all.filter((p) => !p.isSelf);
  const videos = files.filter((file) => mimeOf(file)!.startsWith('video/'));
  const reel = !story && format === 'reel' && videos.length > 0;
  const publish = async () => {
    const price = readPrices(prices);
    const found =
      !story && title.trim().length < 3
        ? tr('Le titre doit faire au moins 3 caractères.')
        : !nobody && people.length === 0 && !appears
          ? tr('Indiquez les personnes filmées, ou cochez « Personne n’apparaît ».')
          : access === 'paid' && !price
            ? tr('Indiquez le prix en dollars (les gourdes peuvent rester vides).')
            : schedule !== null && !scheduleDate(schedule)
              ? tr('Choisissez une date à venir, dans les 90 jours.')
              : !attest
                ? tr('Cochez l’engagement sur les droits et le consentement.')
                : null;
    if (found) return setError(found);
    setBusy(true);
    setError(null);
    if (story) {
      for (const file of files) {
        if (!mimeOf(file)!.startsWith('video/') || (await videoSeconds(file)) <= 121) continue;
        setBusy(false);
        return setError(tr('Une story dure 2 minutes au maximum.'));
      }
    }
    if (reel) {
      for (const file of videos) {
        if ((await videoSeconds(file)) <= 91) continue;
        setBusy(false);
        return setError(tr('Un reel dure 90 secondes au maximum.'));
      }
    }
    const { uploads, published, group } = done.current;
    const performerIds = nobody ? [] : [...(appears ? [me.id] : []), ...people];
    try {
      for (const [index, file] of files.entries()) {
        if (published.has(file)) continue;
        setCurrent(index + 1);
        setProgress(0);
        const kind = mimeOf(file)!.startsWith('image/') ? 'photo' : 'video';
        if (!uploads.has(file)) uploads.set(file, await upload(kind, file, setProgress));
        await api('POST', '/v1/videos', {
          uploadId: uploads.get(file),
          title: story && title.trim().length < 3 ? tr('Story') : title.trim(),
          description: story ? '' : description.trim(),
          visibility: hidden || request ? 'private' : 'public',
          performerIds,
          noPeople: performerIds.length === 0,
          attestRights: true,
          kind,
          story,
          ...(reel && kind === 'video' && { reel: true }),
          ...(!story && files.length > 1 && { groupId: group }),
          ...(request && { requestId: request }),
          ...(schedule !== null && { publishAt: scheduleDate(schedule)!.toISOString() }),
          access: request ? 'free' : access,
          ...(!request && access === 'paid' && { priceHtg: price!.htg, priceUsd: price!.usd }),
        });
        published.add(file);
      }
      invalidate('videos:mine');
      invalidate('studio');
      toast(request ? tr('Envoyé. Quand les médias sont prêts, touchez « Livrer ».') : schedule !== null ? tr('Envoyé. La mise en ligne aura lieu à l’heure choisie.') : tr('Envoyé. Elle sera en ligne dès que le traitement sera terminé.'));
      go(request ? '/commandes' : story ? '/' : '/chaine');
    } catch (e) {
      setBusy(false);
      setError(errorMessage(e));
    }
  };

  return (
    <div class="screen">
      <AppBar
        leading={busy || done.current.published.size > 0 ? <BackButton /> : <IconButton icon="arrow_back" label={tr('Retour à la galerie')} onClick={() => setChosen(false)} />}
        title={story ? tr('Nouvelle story') : tr('Publier')}
      />
      <main class="content watch form">
        <div class="strip">
          {files.map((file, i) => (
            <span key={i}>
              <MediaThumb file={file} />
            </span>
          ))}
        </div>
        {story && <p class="muted">{tr('Visible pendant 24 heures. Une vidéo dure 2 minutes au maximum.')}</p>}
        <h3>{tr('Détails')}</h3>
        <Field label={story ? tr('Légende (facultatif)') : tr('Titre')} maxLength={120} value={title} onInput={(e) => setTitle(e.currentTarget.value)} />
        {!story && <TextArea label={tr('Légende')} maxLength={2000} value={description} onValue={setDescription} />}
        {!story && videos.length > 0 && (
          <>
            <h3>{tr('Format')}</h3>
            <Chips
              label={tr('Format')}
              value={format}
              onChange={setFormat}
              options={[
                ['video', tr('Vidéo')],
                ['reel', tr('Reels')],
              ]}
            />
          </>
        )}
        {request && <p class="muted">{tr('Livraison privée : seul le client verra ces médias.')}</p>}
        {!story && !request && <Switch title={tr('Publication privée')} subtitle={tr('Visible par vous seul.')} checked={hidden} onChange={setHidden} />}
        {!request && (
          <>
            <h3>{tr('Qui peut voir ?')}</h3>
            <Chips
              label={tr('Qui peut voir ?')}
              value={access}
              onChange={setAccess}
              options={[
                ['free', tr('Gratuit')],
                ['subscribers', tr('Mes abonnés')],
                ['paid', tr('Payant à l’unité')],
              ]}
            />
            {access === 'paid' && <PriceFields value={prices} onChange={setPrices} />}
            {access === 'subscribers' && (
              <Button variant="text" icon="sell_outlined" onClick={() => go('/tarifs')}>
                {tr('Fixer le prix de mon abonnement')}
              </Button>
            )}
          </>
        )}
        {!request && <ScheduleFields value={schedule} onChange={setSchedule} />}
        <h3>{tr('Personnes filmées')}</h3>
        <Check title={tr('Personne n’apparaît')} checked={nobody} onChange={setNobody} />
        {!nobody && (
          <>
            <Check title={tr('J’apparais')} checked={appears} onChange={setAppears} />
            {others.map((p) => (
              <Check
                key={p.id}
                title={p.legalName}
                subtitle={statusOf(p.status)}
                disabled={p.status === 'rejected'}
                checked={people.includes(p.id)}
                onChange={(on) => setPeople(on ? [...people, p.id] : people.filter((id) => id !== p.id))}
              />
            ))}
            <Button variant="outlined" icon="person_add_alt" onClick={() => setSheet('other')}>
              {tr('Ajouter une autre personne')}
            </Button>
          </>
        )}
        <Check title={tr('Je détiens les droits et toute personne visible est majeure et consentante.')} checked={attest} onChange={setAttest} />
        {error && <p class="error">{error}</p>}
        {busy && (
          <>
            <Spinner />
            {/* La barre dit où en est l'envoi. */}
            {progress > 0 && progress < 1 && <progress max={1} value={progress} />}
          </>
        )}
        <Button block disabled={busy} onClick={() => void publish()}>
          {busy ? (files.length > 1 ? tr('Envoi {0} sur {1}…', [current, files.length]) : tr('Envoi en cours…')) : tr('Publier')}
        </Button>
      </main>
      {sheet && <PerformerSheet self={false} onClose={() => setSheet(null)} />}
    </div>
  );
}
