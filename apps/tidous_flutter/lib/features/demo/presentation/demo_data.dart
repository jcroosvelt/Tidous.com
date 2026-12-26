/// Contenu fictif, affiché avec le badge « DÉMO » en attendant l'upload réel.
class DemoVideo {
  const DemoVideo(this.id, this.title, this.author, this.duration, this.stats);
  final int id;
  final String title;
  final String author;
  final String duration;
  final String stats;
}

const demoVideos = [
  DemoVideo(0, 'Bienvenue sur Tidous', 'Tidous', '03:15', '2,8 M vues • il y a 3 semaines'),
  DemoVideo(1, 'Haïti, mon pays 🇭🇹', 'AyitiVlog', '12:34', '2,4 M vues • il y a 1 mois'),
  DemoVideo(2, 'Réussir en ligne 📈', 'JeanD', '18:20', '1,8 M vues • il y a 2 mois'),
  DemoVideo(3, 'Le geste du jour', 'Lakay', '09:02', '640 k vues • il y a 5 jours'),
  DemoVideo(4, 'Soirée entre amis', 'MarieLove', '05:47', '312 k vues • hier'),
];
