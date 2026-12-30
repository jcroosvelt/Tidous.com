import { useEffect } from 'preact/hooks';
import { tr, language } from './lib/i18n';
import { go, guard, isAccountPage, location, replace } from './lib/router';
import { session, signedBefore, type Profile } from './lib/session';
import { useSignal } from './lib/store';
import { Checkout } from './components/checkout';
import { Confirm } from './components/confirm';
import { CookieBanner } from './components/cookie-banner';
import { IncomingCall } from './components/incoming-call';
import { Shield } from './components/shield';
import { listen } from './lib/realtime';
import { inCreatorSpace, siteDomain } from './lib/site';
import { CallPage, CallsPage } from './pages/calls';
import { LiveListPage, LiveRoomPage } from './pages/live';
import { ChatPage, ConversationsPage } from './pages/messages';
import { ForgotPasswordPage, LoginPage, RegisterPage } from './pages/auth';
import { PublicChannelPage } from './pages/channel';
import { ContactPage, SupportInboxPage } from './pages/contact';
import { AuditPage, FinancePage, ModerationPage } from './pages/admin';
import { EarningsPage, PlansPage, PurchasesPage } from './pages/billing';
import { AddressPage, CreatorPricesPage } from './pages/creator';
import { OrdersPage } from './pages/orders';
import { PublishPage } from './pages/publish';
import { StatisticsPage } from './pages/statistics';
import { EditVideoPage, StudioPage } from './pages/studio';
import { DeleteAccountPage, EditProfilePage, IconPage, PasswordPage, SessionsPage, SettingsPage } from './pages/account';
import { HistoryPage, SavedPage } from './pages/library';
import { MyChannelPage } from './pages/my-channel';
import { BlockedPage, NotificationChoicesPage } from './pages/preferences';
import { NotificationsPage, type NoticeCategory } from './pages/notifications';
import { StoryPage } from './pages/stories';
import { ExplorePage } from './pages/explore';
import { adultConfirmed, AgeGate, previewOpened } from './pages/gate';
import { HelpPage } from './pages/help';
import { HomePage } from './pages/feed';
import { SharedPage } from './pages/shared';
import { InstallPage } from './pages/install';
import { ReleasesPage } from './pages/releases';
import { Splash } from './pages/splash';
import { WatchPage } from './pages/watch';
import { pushSupported, syncPush } from './lib/push';
import { Brand, Button, Toasts } from './ui/ui';

function Page({ path, query, user }: { path: string; query: URLSearchParams; user: Profile | null }) {
  const [, first = '', second] = path.split('/').map(decodeURIComponent);
  switch (first) {
    case '':
    case 'shorts':
      return <HomePage user={user} tab={query.get('onglet') === 'abonnements' ? 'following' : 'new'} />;
    case 'connexion':
      return <LoginPage />;
    case 'inscription':
      return <RegisterPage />;
    case 'mot-de-passe':
      return <ForgotPasswordPage />;
    case 'installer':
      return <InstallPage />;
    case 'versions':
      return <ReleasesPage user={user!} />;
    case 'aide':
      return <HelpPage user={user} />;
    case 'contact':
      return <ContactPage key={query.toString()} user={user} subject={query.get('sujet')} />;
    case 'explorer':
      return <ExplorePage signedIn={!!user} />;
    case 'video': {
      if (!second) break;
      // Les identifiants numériques désignent le contenu de démonstration.
      return <WatchPage key={second} id={second} user={user} />;
    }
    case 'c':
      if (!second) break;
      return <PublicChannelPage key={second} username={second} signedIn={!!user} />;
    case 'p':
      if (!second) break;
      return <SharedPage key={second} token={second} />;
    case 'enregistres':
      return <SavedPage />;
    case 'historique':
      return <HistoryPage />;
    case 'notifications':
      return <NotificationsPage key={query.toString()} category={query.get('type') as NoticeCategory | null} />;
    case 'stories':
      if (!second) break;
      return <StoryPage key={second} author={second} />;
  }
  // Les pages qui suivent montrent le compte : sans lui, la garde renvoie à la connexion.
  if (user) {
    switch (first) {
      case 'chaine':
        return <MyChannelPage user={user} />;
      case 'profil':
        return <EditProfilePage user={user} />;
      case 'parametres':
        return <SettingsPage user={user} />;
      case 'appareils':
        return <SessionsPage />;
      case 'bloques':
        return <BlockedPage />;
      case 'reglages-notifications':
        return <NotificationChoicesPage />;
      case 'securite':
        return <PasswordPage user={user} />;
      case 'supprimer-compte':
        return <DeleteAccountPage user={user} />;
      case 'icone':
        return <IconPage />;
      case 'publier':
        return <PublishPage key={query.toString()} story={query.get('story') === '1'} request={query.get('commande')} />;
      case 'statistiques':
        return <StatisticsPage />;
      case 'studio':
        return second ? <EditVideoPage key={second} id={second} /> : <StudioPage />;
      case 'tarifs':
        return <CreatorPricesPage />;
      case 'adresse':
        return <AddressPage />;
      case 'abonnement':
        return <PlansPage />;
      case 'achats':
        return <PurchasesPage />;
      case 'revenus':
        return <EarningsPage />;
      case 'commandes':
        return <OrdersPage />;
      case 'moderation':
        return <ModerationPage user={user} />;
      case 'finances':
        return <FinancePage user={user} />;
      case 'journal':
        return <AuditPage user={user} />;
      case 'assistance':
        return <SupportInboxPage user={user} />;
      case 'messages':
        return second ? <ChatPage key={second} id={second} user={user} /> : <ConversationsPage user={user} />;
      case 'direct':
        return second ? <LiveRoomPage key={second} id={second} /> : <LiveListPage />;
      case 'appel':
        return <CallPage />;
      case 'appels':
        return <CallsPage />;
    }
  }
  return <NotFound />;
}

const NotFound = () => (
  <div class="screen">
    <main class="not-found">
      <Brand height={56} />
      <strong class="pink">404</strong>
      <h1>{tr('Cette page n’existe pas')}</h1>
      <p>{tr('L’adresse est mal écrite, ou la page a été retirée.')}</p>
      <Button onClick={() => go('/')}>{tr('Retour à l’accueil')}</Button>
    </main>
  </div>
);

export function App() {
  const current = useSignal(language);
  const { loading, user } = useSignal(session);
  const { path, query } = useSignal(location);
  const adult = useSignal(adultConfirmed);
  const preview = useSignal(previewOpened);

  useEffect(() => void (document.documentElement.lang = current), [current]);
  useEffect(() => (user ? listen() : undefined), [user?.id]);
  useEffect(() => void (user && syncPush(user.id)), [user?.id, current]);
  // Une notification touchée alors que le site est ouvert : on va à sa page.
  useEffect(() => {
    if (!pushSupported()) return;
    const open = (event: MessageEvent<{ open?: string }>) => event.data?.open && go(event.data.open);
    navigator.serviceWorker.addEventListener('message', open);
    navigator.serviceWorker.startMessages();
    return () => navigator.serviceWorker.removeEventListener('message', open);
  }, []);
  // Tant que la session n'est pas connue, on ne renvoie personne ailleurs.
  const redirect = loading ? null : guard(!!user, path);
  useEffect(() => void (redirect && replace(redirect)), [redirect]);
  // La messagerie s'ouvre à l'adresse principale, même depuis l'espace d'un créateur.
  const elsewhere = path.startsWith('/messages') && inCreatorSpace(window.location.hostname);
  useEffect(() => void (elsewhere && window.location.assign(`https://${siteDomain}/${window.location.hash}`)), [elsewhere]);

  // La question de l'âge s'affiche sans attendre le serveur, sauf à qui était connecté la dernière fois.
  const gated = !user && !(adult && (isAccountPage(path) || preview));
  let screen;
  if (loading && (signedBefore() || !gated)) screen = <Splash />;
  else if (redirect || elsewhere) screen = <Splash />;
  else if (gated) screen = <AgeGate />;
  else screen = <Page path={path} query={query} user={user} />;

  return (
    <>
      {screen}
      <CookieBanner />
      <Checkout />
      <Confirm />
      <IncomingCall signedIn={!!user} />
      <Toasts />
      <Shield signedIn={!!user} />
    </>
  );
}
