/// Contenu fictif, affiché avec le badge « DÉMO » en attendant l'upload réel.
class DemoVideo {
  const DemoVideo(this.id, this.title, this.author, this.duration, this.stats, this.category);
  final int id;
  final String title;
  final String author;
  final String duration;
  final String stats;
  final String category;
}

const demoCategories = ['Tous', 'Musique', 'Sport', 'Cinéma'];

const demoVideos = [
  DemoVideo(0, 'La musique nous unit', 'TiMizik', '03:15', '2,8 M vues • il y a 3 semaines', 'Musique'),
  DemoVideo(1, 'Haïti, mon pays 🇭🇹', 'AyitiVlog', '12:34', '2,4 M vues • il y a 1 mois', 'Cinéma'),
  DemoVideo(2, 'Réussir en ligne 📈', 'JeanD', '18:20', '1,8 M vues • il y a 2 mois', 'Cinéma'),
  DemoVideo(3, 'Match du dimanche', 'SportLakay', '09:02', '640 k vues • il y a 5 jours', 'Sport'),
  DemoVideo(4, 'Session acoustique', 'MarieLove', '05:47', '312 k vues • hier', 'Musique'),
];
