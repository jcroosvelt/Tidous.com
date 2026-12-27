import { useEffect } from 'preact/hooks';
import { tr, language } from './lib/i18n';
import { guard, isAccountPage, location, replace } from './lib/router';
import { session, signedBefore, type Profile } from './lib/session';
import { useSignal } from './lib/store';
import { Checkout } from './components/checkout';
import { CookieBanner } from './components/cookie-banner';
import { Shield } from './components/shield';
import { ForgotPasswordPage, LoginPage, RegisterPage } from './pages/auth';
import { PublicChannelPage } from './pages/channel';
import { DemoPage } from './pages/demo';
import { demoVideos } from './pages/demo-data';
import { ExplorePage } from './pages/explore';
import { adultConfirmed, AgeGate, previewOpened } from './pages/gate';
import { HomePage } from './pages/home';
import { SharedPage } from './pages/shared';
import { Splash } from './pages/splash';
import { WatchPage } from './pages/watch';
import { AppBar, BackButton, Center, Toasts } from './ui/ui';

function Page({ path, query, user }: { path: string; query: URLSearchParams; user: Profile | null }) {
  const [, first = '', second] = path.split('/').map(decodeURIComponent);
  switch (first) {
    case '':
      return <HomePage user={user} />;
    case 'connexion':
      return <LoginPage />;
    case 'inscription':
      return <RegisterPage />;
    case 'mot-de-passe':
      return <ForgotPasswordPage />;
    case 'explorer':
      return <ExplorePage signedIn={!!user} />;
    case 'video': {
      if (!second) break;
      // Les identifiants numériques désignent le contenu de démonstration.
      const demo = demoVideos.find((v) => String(v.id) === second);
      return demo ? <DemoPage video={demo} /> : <WatchPage key={second} id={second} playlist={query.get('liste')} user={user} />;
    }
    case 'c':
      if (!second) break;
      return <PublicChannelPage key={second} username={second} signedIn={!!user} />;
    case 'p':
      if (!second) break;
      return <SharedPage key={second} token={second} />;
  }
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} />
      <Center>{tr('Pas encore disponible.')}</Center>
    </div>
  );
}

export function App() {
  const current = useSignal(language);
  const { loading, user } = useSignal(session);
  const { path, query } = useSignal(location);
  const adult = useSignal(adultConfirmed);
  const preview = useSignal(previewOpened);

  useEffect(() => void (document.documentElement.lang = current), [current]);
  // Tant que la session n'est pas connue, on ne renvoie personne ailleurs.
  const redirect = loading ? null : guard(!!user, path);
  useEffect(() => void (redirect && replace(redirect)), [redirect]);

  // La question de l'âge s'affiche sans attendre le serveur, sauf à qui était connecté la dernière fois.
  const gated = !user && !(adult && (isAccountPage(path) || preview));
  let screen;
  if (loading && (signedBefore() || !gated)) screen = <Splash />;
  else if (redirect) screen = <Splash />;
  else if (gated) screen = <AgeGate />;
  else screen = <Page path={path} query={query} user={user} />;

  return (
    <>
      {screen}
      <CookieBanner />
      <Checkout />
      <Toasts />
      <Shield signedIn={!!user} />
    </>
  );
}
