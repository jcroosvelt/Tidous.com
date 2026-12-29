import type { ButtonHTMLAttributes, ComponentChildren, InputHTMLAttributes } from 'preact';
import { Picture } from '../components/picture';
import { useEffect, useRef, useState } from 'preact/hooks';
import logo from '@flutter/assets/images/logo-horizontal-clair.webp';
import silhouette from '@flutter/assets/images/silhouette.webp';
import { errorMessage } from '../lib/api';
import { language, tr } from '../lib/i18n';
import type { Query } from '../lib/query';
import { back } from '../lib/router';
import { signal, useSignal } from '../lib/store';
import { icons, type IconName } from './icons';

export function Icon({ name, size = 24, label, color }: { name: IconName; size?: number; label?: string; color?: string }) {
  return <span class="icon" style={{ width: `${size}px`, height: `${size}px`, color }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} dangerouslySetInnerHTML={{ __html: icons[name] }} />;
}

/** Le logo posé sur une publication, petit, en haut à droite. */
export const Mark = () => <img class="logo-mark" src={logo} alt="" />;

export const Brand = ({ height = 32 }: { height?: number }) => <img class="brand" src={logo} alt="Tidous" style={{ height: `${height}px` }} />;

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'icon'> & { variant?: 'filled' | 'text' | 'outlined' | 'tonal'; icon?: IconName; small?: boolean; block?: boolean };

export function Button({ variant = 'filled', icon, small, block, class: extra, children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button type={type} class={['btn', variant, small && 'small', block && 'block', extra].filter(Boolean).join(' ')} {...rest}>
      {icon && <Icon name={icon} size={18} />}
      {children}
    </button>
  );
}

/** Icône seule ; son nom reste lu par les lecteurs d'écran et affiché au survol. */
export function IconButton({ icon, label, size = 24, active, class: extra, ...rest }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'icon'> & { icon: IconName; label: string; size?: number; active?: boolean }) {
  return (
    <button type="button" class={['icon-btn', active && 'active', extra].filter(Boolean).join(' ')} title={label} aria-label={label} {...rest}>
      <Icon name={icon} size={size} />
    </button>
  );
}

export function Field({ label, error, helper, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string | null; helper?: string }) {
  return (
    <label class={error ? 'field invalid' : 'field'}>
      <span>{label}</span>
      <input {...rest} />
      {(error || helper) && <small>{error || helper}</small>}
    </label>
  );
}

/** Page simple, hors de l'application : elle se lit sans compte et sans confirmer son âge. */
export const PrivacyLink = () => (
  <a class="privacy" href={`/confidentialite#${language.get()}`}>
    {tr('Politique de confidentialité')}
  </a>
);

export const TermsLink = () => (
  <a class="privacy" href={`/conditions#${language.get()}`}>
    {tr('Conditions d’utilisation')}
  </a>
);

/** Attente : la silhouette du logo tourne sur elle-même. */
export const Spinner = ({ height = 56 }: { height?: number }) => <img class="spinner" src={silhouette} alt="" role="progressbar" aria-label={tr('Chargement…')} style={{ height: `${height}px` }} />;
/** Attente, erreur, puis le contenu : le même déroulé pour toute liste lue au serveur. */
export function Loaded<T>({ query, children }: { query: Query<T>; children: (data: T) => ComponentChildren }) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  return <Center>{query.error ? errorMessage(query.error) : <Spinner />}</Center>;
}

/** Demande confirmation avant d'effacer. */
export function Confirm({ question, action, onYes, onClose }: { question: string; action?: string; onYes: () => void; onClose: () => void }) {
  return (
    <Modal dialog label={question} onClose={onClose}>
      <p>{question}</p>
      <div class="modal-actions">
        <Button variant="text" onClick={onClose}>
          {tr('Annuler')}
        </Button>
        <Button
          onClick={() => {
            onClose();
            onYes();
          }}
        >
          {action ?? tr('Effacer')}
        </Button>
      </div>
    </Modal>
  );
}

/** Choix unique parmi quelques pastilles. */
export function Chips<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return (
    <div class="chips" role="radiogroup" aria-label={label}>
      {options.map(([key, text]) => (
        <button type="button" role="radio" aria-checked={key === value} key={key} onClick={() => onChange(key)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function Check({ checked, onChange, disabled, title, subtitle }: { checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean; title: ComponentChildren; subtitle?: ComponentChildren }) {
  return (
    <label class="check-row">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.currentTarget.checked)} />
      <span>
        {title}
        {subtitle && <small>{subtitle}</small>}
      </span>
    </label>
  );
}

export function Switch({ checked, onChange, title, subtitle }: { checked: boolean; onChange: (checked: boolean) => void; title: string; subtitle: string }) {
  return (
    <label class="switch">
      <span>
        <strong>{title}</strong>
        <small>{subtitle}</small>
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.currentTarget.checked)} />
    </label>
  );
}

export function TextArea({ label, value, onValue, rows = 3, maxLength }: { label: string; value: string; onValue: (value: string) => void; rows?: number; maxLength: number }) {
  return (
    <label class="field">
      <span>{label}</span>
      <textarea class="input" rows={rows} maxLength={maxLength} value={value} onInput={(e) => onValue(e.currentTarget.value)} />
      <small>{`${value.length}/${maxLength}`}</small>
    </label>
  );
}

export const Center = ({ children }: { children: ComponentChildren }) => <div class="center">{children}</div>;

/** La photo du compte `username`, sinon une couleur et une initiale tirées du nom. */
export function Avatar({ name, username, radius = 18 }: { name: string; username?: string; radius?: number }) {
  let hash = 0;
  for (const c of name) hash = (hash * 31 + c.codePointAt(0)!) >>> 0;
  return (
    <span class="avatar" style={{ width: `${radius * 2}px`, height: `${radius * 2}px`, fontSize: `${radius * 0.9}px`, background: `color-mix(in srgb, var(--pink) ${(hash % 10) * 10}%, var(--purple))` }} aria-hidden>
      {(name[0] ?? '?').toUpperCase()}
      {username && <Picture username={username} kind="avatar" />}
    </span>
  );
}

const palettes = [
  ['#3A0CA3', '#F72585'],
  ['#023E8A', '#00B4D8'],
  ['#5A189A', '#FF9E00'],
  ['#14213D', '#2A9D8F'],
  ['#240046', '#7B2CBF'],
];

/** Visuel abstrait qui remplace images et vidéos tant qu'il n'y en a pas. */
export function DemoArt({ seed, icon = 'play_circle_outline', radius = 0, class: extra, children }: { seed: number; icon?: IconName; radius?: number; class?: string; children?: ComponentChildren }) {
  const [a, b] = palettes[seed % palettes.length]!;
  return (
    <div class={`art ${extra ?? ''}`} style={{ background: `linear-gradient(135deg, ${a}, ${b})`, borderRadius: `${radius}px` }}>
      <span class="art-icon">
        <Icon name={icon} size={48} />
      </span>
      {children}
    </div>
  );
}

export function AppBar({ title, leading, actions }: { title?: ComponentChildren; leading?: ComponentChildren; actions?: ComponentChildren }) {
  return (
    <header class="appbar">
      {leading}
      {title ? <h1>{title}</h1> : <span class="grow" />}
      <div class="actions">{actions}</div>
    </header>
  );
}

export const BackButton = () => <IconButton icon="arrow_back" label={tr('Retour')} onClick={back} />;

/** Message bref en bas de l'écran. */
const message = signal<{ text: string; id: number } | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;

export function toast(text: string): void {
  clearTimeout(timer);
  message.set({ text, id: Date.now() });
  timer = setTimeout(() => message.set(null), 4000);
}

export function Toasts() {
  const current = useSignal(message);
  return (
    <div class="toasts" role="status" aria-live="polite">
      {current && <div key={current.id} class="toast">{current.text}</div>}
    </div>
  );
}

/** Feuille qui monte du bas de l'écran, ou boîte centrée (`dialog`). */
export function Modal({ onClose, dialog, label, children }: { onClose: () => void; dialog?: boolean; label: string; children: ComponentChildren }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = box.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog
      ref={box}
      class={dialog ? 'dialog' : 'sheet'}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // Un appui sur le fond ferme ; un appui dans la boîte ne fait rien.
      onClick={(e) => e.target === box.current && onClose()}
    >
      <div class="modal-body">{children}</div>
    </dialog>
  );
}

export type MenuItem = { label: string; onSelect: () => void; checked?: boolean };

/** Menu déroulant d'un bouton. */
export function Menu({ label, trigger, items, class: extra }: { label: string; trigger: ComponentChildren; items: MenuItem[]; class?: string }) {
  const [open, setOpen] = useState<Record<string, string> | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => !list.current?.contains(e.target as Node) && setOpen(null);
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    document.addEventListener('pointerdown', close, true);
    document.addEventListener('keydown', escape);
    window.addEventListener('scroll', close, true);
    list.current?.querySelector('button')?.focus();
    return () => {
      document.removeEventListener('pointerdown', close, true);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('scroll', close, true);
    };
  }, [open]);
  const toggle = () => {
    if (open) return setOpen(null);
    const rect = button.current!.getBoundingClientRect();
    // Près du bas, le menu s'ouvre vers le haut.
    const height = items.length * 44 + 16;
    // Depuis la moitié gauche de l'écran, le menu s'ouvre vers la droite : sinon il en sortirait.
    const top = `${rect.bottom + height > window.innerHeight ? Math.max(8, rect.top - height) : rect.bottom}px`;
    setOpen(rect.left + rect.width / 2 < window.innerWidth / 2 ? { top, left: `${Math.max(8, rect.left)}px` } : { top, right: `${Math.max(8, window.innerWidth - rect.right)}px` });
  };
  return (
    <>
      <button ref={button} type="button" class={extra ?? 'icon-btn'} title={label} aria-label={label} aria-haspopup="menu" aria-expanded={!!open} onClick={toggle}>
        {trigger}
      </button>
      {open && (
        <div ref={list} class="menu" role="menu" style={open}>
          {items.map((item) => (
            <button
              type="button"
              role="menuitem"
              key={item.label}
              onClick={() => {
                setOpen(null);
                item.onSelect();
              }}
            >
              {item.checked !== undefined && <span class="check">{item.checked ? '✓' : ''}</span>}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

export function Tile({ leading, title, subtitle, trailing, onClick, class: extra }: { leading?: ComponentChildren; title: ComponentChildren; subtitle?: ComponentChildren; trailing?: ComponentChildren; onClick?: () => void; class?: string }) {
  const content = (
    <>
      {leading && <span class="tile-leading">{leading}</span>}
      <span class="tile-text">
        <span class="tile-title">{title}</span>
        {subtitle && <span class="tile-subtitle">{subtitle}</span>}
      </span>
      {trailing && <span class="tile-trailing">{trailing}</span>}
    </>
  );
  const name = `tile ${extra ?? ''}`;
  return onClick ? (
    <button type="button" class={name} onClick={onClick}>
      {content}
    </button>
  ) : (
    <div class={name}>{content}</div>
  );
}
