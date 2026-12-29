import { language, tr } from '../lib/i18n';
import { useQuery } from '../lib/query';
import { go } from '../lib/router';
import type { Profile } from '../lib/session';
import { useCreator } from '../lib/video';
import { AppBar, BackButton, Button, Loaded } from '../ui/ui';

type Text = Record<'fr' | 'en' | 'es' | 'pt', string>;
type Audience = 'all' | 'visitor' | 'member' | 'viewer' | 'creator';
type Section = { title: Text; items: { q: Text; a: Text; to?: string; label?: string; who?: Audience }[] };

/** Les mêmes questions que dans l'application : un seul fichier, chargé à l'ouverture de la page. */
export function HelpPage({ user }: { user: Profile | null }) {
  const sections = useQuery('help', async () => (await import('../../../tidous_flutter/assets/help.json')).default as Section[]);
  const creator = useCreator(!!user);
  const current = language.get();
  const reaches = (who?: Audience) => who === 'all' ? true : who === 'visitor' ? !user : who === 'viewer' ? !!user && !creator : who === 'creator' ? creator : !!user;
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Aide')} />
      <main class="content watch help">
        <Loaded query={sections}>
          {(list) =>
            list.map((section) => (
              <section key={section.title.fr}>
                <h2>{section.title[current]}</h2>
                {section.items.map((item) => (
                  <details key={item.q.fr}>
                    <summary>{item.q[current]}</summary>
                    <p>{item.a[current]}</p>
                    {item.to && item.label && reaches(item.who) && (
                      <Button variant="text" onClick={() => go(item.to!)}>
                        {tr(item.label)}
                      </Button>
                    )}
                  </details>
                ))}
              </section>
            ))
          }
        </Loaded>
      </main>
    </div>
  );
}
