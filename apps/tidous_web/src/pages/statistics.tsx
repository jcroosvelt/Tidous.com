import { useState } from 'preact/hooks';
import { api } from '../lib/api';
import { tr } from '../lib/i18n';
import { useQuery } from '../lib/query';
import { go } from '../lib/router';
import type { Video } from '../lib/video';
import { Thumbnail } from '../components/video-tile';
import { AppBar, BackButton, Center, Chips, Loaded, Tile } from '../ui/ui';

type Day = { date: string; views: number };
type Counts = { views: number; comments: number; followers: number };
type Analytics = Counts & { days: number; series: Day[]; previous: Counts; top: (Video & { periodViews: number })[] };

/** « 14/12 » à partir de « 2026-12-14 ». */
const short = (date: string) => `${date.slice(8)}/${date.slice(5, 7)}`;

const change = (difference: number) =>
  difference > 0 ? tr('+{0} sur la période d’avant', [difference]) : difference < 0 ? tr('−{0} sur la période d’avant', [-difference]) : tr('Comme la période d’avant');

/** Une graduation ronde, dont la moitié est un nombre entier. */
function ceiling(value: number): number {
  for (let unit = 1; ; unit *= 10) for (const step of [2, 4, 10]) if (step * unit >= value) return step * unit;
}

/** Les vues jour par jour : une colonne par jour, la colonne touchée donne son chiffre. */
function Columns({ series }: { series: Day[] }) {
  const [picked, setPicked] = useState<number | null>(null);
  const top = ceiling(Math.max(1, ...series.map((d) => d.views)));
  const at = Math.min(picked ?? series.length - 1, series.length - 1);
  const day = series[at]!;
  const pick = (e: PointerEvent) => {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setPicked(Math.min(series.length - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * series.length))));
  };
  return (
    <div class="chart">
      <p class="chart-readout" aria-live="polite">
        {tr('{0} · vues : {1}', [short(day.date), day.views])}
      </p>
      <div class="chart-plot">
        <div class="chart-ticks" aria-hidden="true">
          <span>{top}</span>
          <span>{top / 2}</span>
          <span>0</span>
        </div>
        <div class={series.length > 40 ? 'chart-bars dense' : 'chart-bars'} role="img" aria-label={tr('Vues par jour')} onPointerDown={pick} onPointerMove={pick}>
          {series.map((d, i) => (
            <span key={d.date} class={i === at ? 'on' : undefined}>
              {d.views > 0 && <i style={{ height: `max(2px, ${(d.views / top) * 100}%)` }} />}
            </span>
          ))}
        </div>
      </div>
      <div class="chart-days" aria-hidden="true">
        <span>{short(series[0]!.date)}</span>
        <span>{short(series[Math.floor((series.length - 1) / 2)]!.date)}</span>
        <span>{short(series.at(-1)!.date)}</span>
      </div>
    </div>
  );
}

/** Statistiques du créateur : la période choisie, comparée à celle d'avant. */
export function StatisticsPage() {
  const [days, setDays] = useState<'7' | '28' | '90'>('28');
  const offset = -new Date().getTimezoneOffset();
  const stats = useQuery(`studio:analytics:${days}`, () => api<Analytics>('GET', `/v1/creator/analytics?days=${days}&offset=${offset}`));
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Statistiques')} />
      <main class="content screen watch">
        <Chips label={tr('Statistiques')} value={days} onChange={setDays} options={(['7', '28', '90'] as const).map((n) => [n, tr('{0} jours', [n])])} />
        <Loaded query={stats}>
          {(s) => (
            <>
              <div class="figures three">
                {(
                  [
                    [tr('Vues'), s.views, s.previous.views],
                    [tr('Commentaires'), s.comments, s.previous.comments],
                    [tr('Nouveaux abonnés'), s.followers, s.previous.followers],
                  ] as [string, number, number][]
                ).map(([label, value, before]) => (
                  <span key={label}>
                    <small>{label}</small>
                    <strong>{value}</strong>
                    <small>{change(value - before)}</small>
                  </span>
                ))}
              </div>
              <h2 class="section sub">{tr('Vues par jour')}</h2>
              <Columns series={s.series} />
              <p class="muted chart-note">{tr('Une vue : un compte qui ouvre une publication pour la première fois.')}</p>
              <details class="section-box">
                <summary>{tr('Voir les chiffres jour par jour')}</summary>
                <table class="chart-table">
                  <thead>
                    <tr>
                      <th scope="col">{tr('Jour')}</th>
                      <th scope="col">{tr('Vues')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...s.series].reverse().map((d) => (
                      <tr key={d.date}>
                        <td>{short(d.date)}</td>
                        <td>{d.views}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
              <h2 class="section sub">{tr('Les plus vues sur la période')}</h2>
              {s.top.length === 0 ? (
                <Center>{tr('Aucune vue sur cette période.')}</Center>
              ) : (
                s.top.map((v) => (
                  <Tile
                    key={v.id}
                    class="ranked"
                    leading={<Thumbnail url={v.thumbnailUrl} />}
                    title={v.title}
                    subtitle={tr('Vues sur la période : {0}', [v.periodViews])}
                    onClick={() => go(`/video/${v.id}`)}
                  />
                ))
              )}
            </>
          )}
        </Loaded>
      </main>
    </div>
  );
}
