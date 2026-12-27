/** Contenu fictif, affiché avec le badge « DÉMO » en attendant de vraies publications. */
export const demoVideos = [
  { id: 0, title: 'Bienvenue sur Tidous', author: 'Tidous', duration: '03:15', stats: '2,8 M vues • il y a 3 semaines' },
  { id: 1, title: 'Haïti, mon pays 🇭🇹', author: 'AyitiVlog', duration: '12:34', stats: '2,4 M vues • il y a 1 mois' },
  { id: 2, title: 'Réussir en ligne 📈', author: 'JeanD', duration: '18:20', stats: '1,8 M vues • il y a 2 mois' },
  { id: 3, title: 'Le geste du jour', author: 'Lakay', duration: '09:02', stats: '640 k vues • il y a 5 jours' },
  { id: 4, title: 'Soirée entre amis', author: 'MarieLove', duration: '05:47', stats: '312 k vues • hier' },
];

export type DemoVideo = (typeof demoVideos)[number];
