/** Textes affichés sur le téléphone, parfois écran verrouillé : courts, sans titre de publication ni extrait. */
export const LANGUAGES = ['fr', 'en', 'es', 'pt'] as const;
export type Language = (typeof LANGUAGES)[number];

const TEXTS: Record<string, [fr: string, en: string, es: string, pt: string]> = {
  new: ['Vous avez une nouvelle notification.', 'You have a new notification.', 'Tiene una notificación nueva.', 'Você tem uma nova notificação.'],
  follow: ['{0} vous suit.', '{0} is following you.', '{0} le sigue.', '{0} está seguindo você.'],
  comment: ['{0} a commenté une de vos publications.', '{0} commented on one of your posts.', '{0} comentó una de sus publicaciones.', '{0} comentou uma publicação sua.'],
  reply: ['{0} a répondu à votre commentaire.', '{0} replied to your comment.', '{0} respondió a su comentario.', '{0} respondeu ao seu comentário.'],
  like: ['{0} aime une de vos publications.', '{0} likes one of your posts.', 'A {0} le gusta una de sus publicaciones.', '{0} curtiu uma publicação sua.'],
  published: ['Votre publication est en ligne.', 'Your post is online.', 'Su publicación está en línea.', 'Sua publicação está no ar.'],
  rejected: ['Votre publication a été refusée.', 'Your post was rejected.', 'Su publicación fue rechazada.', 'Sua publicação foi recusada.'],
  removed: ['Votre publication a été retirée.', 'Your post was removed.', 'Su publicación fue retirada.', 'Sua publicação foi removida.'],
  new_publication: ['{0} a publié.', '{0} posted.', '{0} publicó.', '{0} publicou.'],
  new_story: ['{0} a ajouté une story.', '{0} added a story.', '{0} añadió una historia.', '{0} adicionou um story.'],
  live: ['{0} est en direct.', '{0} is live.', '{0} está en directo.', '{0} está ao vivo.'],
  renewed: ['Votre abonnement a été renouvelé.', 'Your subscription was renewed.', 'Su suscripción se renovó.', 'Sua assinatura foi renovada.'],
  renewal_failed: ['Le renouvellement de votre abonnement a échoué.', 'Your subscription renewal failed.', 'La renovación de su suscripción falló.', 'A renovação da sua assinatura falhou.'],
  server_error: ['Le serveur a rencontré une erreur.', 'The server hit an error.', 'El servidor tuvo un error.', 'O servidor encontrou um erro.'],
  expiring: ['Un de vos abonnements se termine dans moins de 3 jours.', 'One of your subscriptions ends in less than 3 days.', 'Una de sus suscripciones termina en menos de 3 días.', 'Uma das suas assinaturas termina em menos de 3 dias.'],
  request: ['{0} vous a passé une commande privée.', '{0} sent you a private order.', '{0} le hizo un pedido privado.', '{0} fez um pedido privado para você.'],
  quote: ['{0} vous propose un prix pour votre commande.', '{0} sent a price for your order.', '{0} le propone un precio para su pedido.', '{0} propôs um preço para o seu pedido.'],
  request_paid: ['{0} a payé sa commande.', '{0} paid for their order.', '{0} pagó su pedido.', '{0} pagou o pedido.'],
  request_declined: ['{0} a refusé votre commande.', '{0} declined your order.', '{0} rechazó su pedido.', '{0} recusou o seu pedido.'],
  delivered: ['{0} a livré votre commande.', '{0} delivered your order.', '{0} entregó su pedido.', '{0} entregou o seu pedido.'],
  support_reply: ['L’équipe Tidous a répondu à votre message.', 'The Tidous team answered your message.', 'El equipo de Tidous respondió a su mensaje.', 'A equipe Tidous respondeu à sua mensagem.'],
  app_update: ['Une nouvelle version de Tidous est disponible.', 'A new version of Tidous is available.', 'Hay una nueva versión de Tidous.', 'Há uma nova versão do Tidous.'],
  message: ['{0} vous a envoyé un message.', '{0} sent you a message.', '{0} le envió un mensaje.', '{0} enviou uma mensagem para você.'],
  call: ['{0} vous appelle.', '{0} is calling you.', '{0} le está llamando.', '{0} está ligando para você.'],
};

export function pushText(kind: string, language: Language, actor: string | null, discreet: boolean): string {
  const text = TEXTS[discreet ? 'new' : kind] ?? TEXTS.new!;
  const line = text[LANGUAGES.indexOf(language)]!;
  if (!line.includes('{0}')) return line;
  return actor ? line.replace('{0}', `@${actor}`) : TEXTS.new![LANGUAGES.indexOf(language)]!;
}
