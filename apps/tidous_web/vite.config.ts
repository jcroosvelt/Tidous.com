import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { readTranslations } from './translations.ts';

const flutter = fileURLToPath(new URL('../tidous_flutter', import.meta.url));
const dictionary = `${flutter}/lib/core/i18n/translations.dart`;

function translations(): Plugin {
  return {
    name: 'tidous-translations',
    resolveId: (id) => (id === 'virtual:translations' ? '\0translations' : undefined),
    load(id) {
      if (id !== '\0translations') return;
      this.addWatchFile(dictionary);
      return `export default ${JSON.stringify(readTranslations(dictionary))}`;
    },
  };
}

/** Les pages simples (confidentialité, 404, robots, plan du site) : une seule source, celle du site actuel. */
function plainPages(): Plugin {
  const names = ['confidentialite.html', 'conditions.html', '404.html', 'page.css', 'page.js', '404.js', 'robots.txt', 'sitemap.xml'];
  return {
    name: 'tidous-plain-pages',
    generateBundle() {
      for (const fileName of names) this.emitFile({ type: 'asset', fileName, source: readFileSync(`${flutter}/web/${fileName}`) });
      // Le logo de ces pages garde son adresse actuelle.
      const logo = 'assets/images/logo-horizontal-clair.webp';
      this.emitFile({ type: 'asset', fileName: `assets/${logo}`, source: readFileSync(`${flutter}/${logo}`) });
    },
  };
}

// En développement, l'API locale est servie sur la même adresse que le site, comme en ligne.
const proxy = { '/v1': { target: process.env.DEV_API ?? 'http://localhost:3000', ws: true } };

export default defineConfig({
  plugins: [translations(), plainPages()],
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  resolve: { alias: { '@flutter': flutter } },
  server: { proxy, fs: { allow: ['..'] } },
  preview: { proxy },
  build: { target: 'es2022' },
});
