// Conditions d'utilisation : une seule source pour l'application et la page web
// (web/conditions.html, écrite par `dart run tool/privacy_page.dart`). Elles décrivent ce que le
// serveur fait réellement ; à faire relire par un juriste avant l'ouverture au public.

import 'privacy_text.dart' show PrivacySection;

const termsTitles = {
  'fr': 'Conditions d’utilisation',
  'en': 'Terms of use',
  'es': 'Condiciones de uso',
  'pt': 'Termos de uso',
};

const termsDates = {
  'fr': 'Dernière mise à jour : 28 décembre 2026',
  'en': 'Last updated: 28 December 2026',
  'es': 'Última actualización: 28 de diciembre de 2026',
  'pt': 'Última atualização: 28 de dezembro de 2026',
};

const Map<String, List<PrivacySection>> termsSections = {
  'fr': [
    ('Le service', [
      'Tidous est une plateforme de vidéos et de photos pour adultes. En créant un compte ou en l’utilisant, vous acceptez ces conditions.',
    ]),
    ('18 ans ou plus', [
      'Tidous est réservé aux personnes de 18 ans et plus, et à celles qui ont l’âge légal pour voir ce type de contenu dans leur pays. Vous donnez votre vraie date de naissance.',
    ]),
    ('Votre compte', [
      'Un compte est personnel. Gardez votre mot de passe secret : ce qui est fait avec votre compte est à votre charge.',
      'Vous pouvez supprimer votre compte à tout moment dans les Paramètres. Un créateur qui a des revenus en attente le supprime après leur paiement ; une commande privée payée doit d’abord être livrée ou remboursée.',
    ]),
    ('Publier', [
      'Seuls les créateurs publient. Avant cela, leur identité est vérifiée.',
      'Vous ne publiez que des contenus dont vous avez les droits, avec des adultes identifiés qui ont accepté d’être filmés et d’être montrés.',
      'Vos contenus restent à vous. Vous autorisez Tidous à les héberger, les montrer et les protéger pour faire fonctionner le service. Le logo Tidous apparaît sur les publications.',
    ]),
    ('Ce qui est interdit', [
      'Tout contenu montrant ou suggérant un mineur.',
      'Tout contenu sans le consentement des personnes : images intimes diffusées sans accord, caméra cachée, contrainte, violence réelle, exploitation ou traite.',
      'Les animaux, tout contenu illégal, le harcèlement, les menaces, l’usurpation d’identité, les arnaques et la publicité non voulue.',
      'Ces faits peuvent être signalés aux autorités.',
    ]),
    ('Modération', [
      'Chacun peut signaler une publication, un commentaire, un direct ou un message. Des mots précis dans une description déclenchent aussi un signalement.',
      'L’équipe peut retirer un contenu ou suspendre un compte qui ne respecte pas ces conditions.',
    ]),
    ('Achats et abonnements', [
      'Le prix est affiché avant l’achat, en dollars américains et aussi en gourdes pour les personnes en Haïti.',
      'Un abonnement se renouvelle tout seul au prix accepté jusqu’à ce que vous l’arrêtiez dans « Mes achats ». Il reste actif jusqu’à la fin de la période payée.',
    ]),
    ('Créateurs : revenus', [
      'Tidous garde une part de chaque vente, affichée au créateur.',
      'Les ventes faites jusqu’au 24 du mois sont payées entre le 25 et le 5 du mois suivant, sur le compte indiqué par le créateur. Un remboursement est retiré des revenus.',
    ]),
    ('Regarder, télécharger, partager', [
      'Un achat donne le droit de regarder, pas de redistribuer. Le téléchargement et les captures d’écran sont réservés aux abonnés Tidous et à leur usage personnel.',
      'Il est interdit d’enregistrer un direct ou un appel vidéo, et de contourner les protections du service.',
    ]),
    ('Messages', [
      'La messagerie accepte le texte, la voix, les stickers et les émoticônes. Seuls les abonnés d’un créateur et les autres créateurs peuvent lui écrire.',
    ]),
    ('Responsabilité', [
      'Chacun répond de ce qu’il publie. Tidous fait de son mieux pour que le service fonctionne, sans pouvoir promettre qu’il ne s’arrêtera jamais.',
    ]),
    ('Contact et changements', [
      'L’adresse de contact, pour une question, une contestation ou un retrait de contenu, sera indiquée ici avant l’ouverture au public.',
      'Si ces conditions changent, la date en haut de la page change aussi.',
    ]),
  ],
  'en': [
    ('The service', [
      'Tidous is a video and photo platform for adults. By creating an account or using it, you accept these terms.',
    ]),
    ('18 or over', [
      'Tidous is only for people aged 18 and over who are of legal age to view this kind of content in their country. You give your real date of birth.',
    ]),
    ('Your account', [
      'An account is personal. Keep your password secret: you are responsible for what is done with your account.',
      'You can delete your account at any time in Settings. A creator with earnings waiting deletes it after they are paid; a paid private order must first be delivered or refunded.',
    ]),
    ('Publishing', [
      'Only creators publish. Their identity is checked first.',
      'You only publish content you hold the rights to, with identified adults who agreed to be filmed and shown.',
      'Your content stays yours. You allow Tidous to host, show and protect it to run the service. The Tidous logo appears on publications.',
    ]),
    ('What is forbidden', [
      'Any content showing or suggesting a minor.',
      'Any content without the consent of the people shown: intimate images shared without permission, hidden cameras, coercion, real violence, exploitation or trafficking.',
      'Animals, any illegal content, harassment, threats, impersonation, scams and unwanted advertising.',
      'These acts may be reported to the authorities.',
    ]),
    ('Moderation', [
      'Anyone can report a publication, a comment, a live or a message. Certain words in a description also raise a report.',
      'The team may remove content or suspend an account that breaks these terms.',
    ]),
    ('Purchases and subscriptions', [
      'The price is shown before you buy, in US dollars and also in gourdes for people in Haiti.',
      'A subscription renews on its own at the accepted price until you stop it in “My purchases”. It stays active until the end of the paid period.',
    ]),
    ('Creators: earnings', [
      'Tidous keeps a share of each sale, shown to the creator.',
      'Sales made up to the 24th of a month are paid between the 25th and the 5th of the next month, to the account given by the creator. A refund is taken back from earnings.',
    ]),
    ('Watching, downloading, sharing', [
      'A purchase gives the right to watch, not to redistribute. Downloads and screenshots are reserved for Tidous subscribers and their personal use.',
      'It is forbidden to record a live or a video call, and to get around the protections of the service.',
    ]),
    ('Messages', [
      'Messaging accepts text, voice, stickers and emoji. Only a creator’s subscribers and other creators can write to them.',
    ]),
    ('Liability', [
      'Each person answers for what they publish. Tidous does its best to keep the service running, without being able to promise that it will never stop.',
    ]),
    ('Contact and changes', [
      'The contact address, for a question, a dispute or a content removal request, will be shown here before the public opening.',
      'If these terms change, the date at the top of the page changes too.',
    ]),
  ],
  'es': [
    ('El servicio', [
      'Tidous es una plataforma de videos y fotos para adultos. Al crear una cuenta o usarla, usted acepta estas condiciones.',
    ]),
    ('18 años o más', [
      'Tidous está reservado a mayores de 18 años que tengan la edad legal para ver este tipo de contenido en su país. Usted da su verdadera fecha de nacimiento.',
    ]),
    ('Su cuenta', [
      'La cuenta es personal. Guarde su contraseña en secreto: usted responde de lo que se haga con su cuenta.',
      'Puede eliminar su cuenta en cualquier momento en Ajustes. Un creador con ingresos pendientes la elimina después del pago; un pedido privado pagado debe entregarse o reembolsarse antes.',
    ]),
    ('Publicar', [
      'Solo publican los creadores. Antes se verifica su identidad.',
      'Usted solo publica contenidos de los que tiene los derechos, con adultos identificados que aceptaron ser filmados y mostrados.',
      'Sus contenidos siguen siendo suyos. Usted autoriza a Tidous a alojarlos, mostrarlos y protegerlos para que el servicio funcione. El logotipo de Tidous aparece en las publicaciones.',
    ]),
    ('Lo que está prohibido', [
      'Todo contenido que muestre o sugiera a un menor.',
      'Todo contenido sin el consentimiento de las personas: imágenes íntimas difundidas sin permiso, cámara oculta, coacción, violencia real, explotación o trata.',
      'Animales, todo contenido ilegal, acoso, amenazas, suplantación de identidad, estafas y publicidad no deseada.',
      'Estos hechos pueden denunciarse a las autoridades.',
    ]),
    ('Moderación', [
      'Cualquiera puede denunciar una publicación, un comentario, un directo o un mensaje. Ciertas palabras en una descripción también generan una denuncia.',
      'El equipo puede retirar un contenido o suspender una cuenta que no respete estas condiciones.',
    ]),
    ('Compras y suscripciones', [
      'El precio se muestra antes de comprar, en dólares estadounidenses y también en gourdes para quienes están en Haití.',
      'La suscripción se renueva sola al precio aceptado hasta que usted la detenga en «Mis compras». Sigue activa hasta el final del periodo pagado.',
    ]),
    ('Creadores: ingresos', [
      'Tidous se queda con una parte de cada venta, que se muestra al creador.',
      'Las ventas hechas hasta el 24 del mes se pagan entre el 25 y el 5 del mes siguiente, en la cuenta indicada por el creador. Un reembolso se descuenta de los ingresos.',
    ]),
    ('Ver, descargar, compartir', [
      'Una compra da derecho a ver, no a redistribuir. Las descargas y capturas de pantalla están reservadas a los suscriptores de Tidous y a su uso personal.',
      'Está prohibido grabar un directo o una videollamada y eludir las protecciones del servicio.',
    ]),
    ('Mensajes', [
      'La mensajería admite texto, voz, stickers y emojis. Solo los suscriptores de un creador y los otros creadores pueden escribirle.',
    ]),
    ('Responsabilidad', [
      'Cada uno responde de lo que publica. Tidous hace lo posible para que el servicio funcione, sin poder prometer que nunca se detendrá.',
    ]),
    ('Contacto y cambios', [
      'La dirección de contacto, para una pregunta, una reclamación o una retirada de contenido, se indicará aquí antes de la apertura al público.',
      'Si estas condiciones cambian, también cambia la fecha en la parte superior de la página.',
    ]),
  ],
  'pt': [
    ('O serviço', [
      'O Tidous é uma plataforma de vídeos e fotos para adultos. Ao criar uma conta ou usá-la, você aceita estes termos.',
    ]),
    ('18 anos ou mais', [
      'O Tidous é reservado a maiores de 18 anos que tenham a idade legal para ver este tipo de conteúdo no seu país. Você informa a sua verdadeira data de nascimento.',
    ]),
    ('Sua conta', [
      'A conta é pessoal. Mantenha a senha em segredo: você responde pelo que for feito com a sua conta.',
      'Você pode excluir a conta a qualquer momento nas Configurações. Um criador com ganhos pendentes a exclui depois do pagamento; um pedido privado pago deve antes ser entregue ou reembolsado.',
    ]),
    ('Publicar', [
      'Só os criadores publicam. Antes disso, a identidade deles é verificada.',
      'Você só publica conteúdos sobre os quais tem os direitos, com adultos identificados que aceitaram ser filmados e mostrados.',
      'Seus conteúdos continuam sendo seus. Você autoriza o Tidous a hospedá-los, mostrá-los e protegê-los para o serviço funcionar. O logotipo do Tidous aparece nas publicações.',
    ]),
    ('O que é proibido', [
      'Todo conteúdo que mostre ou sugira um menor.',
      'Todo conteúdo sem o consentimento das pessoas: imagens íntimas divulgadas sem permissão, câmera escondida, coação, violência real, exploração ou tráfico.',
      'Animais, todo conteúdo ilegal, assédio, ameaças, falsidade de identidade, golpes e publicidade indesejada.',
      'Esses fatos podem ser denunciados às autoridades.',
    ]),
    ('Moderação', [
      'Qualquer pessoa pode denunciar uma publicação, um comentário, uma live ou uma mensagem. Certas palavras numa descrição também geram uma denúncia.',
      'A equipe pode retirar um conteúdo ou suspender uma conta que não respeite estes termos.',
    ]),
    ('Compras e assinaturas', [
      'O preço aparece antes da compra, em dólares americanos e também em gourdes para quem está no Haiti.',
      'A assinatura se renova sozinha pelo preço aceito até você a interromper em “Minhas compras”. Ela fica ativa até o fim do período pago.',
    ]),
    ('Criadores: ganhos', [
      'O Tidous fica com uma parte de cada venda, mostrada ao criador.',
      'As vendas feitas até o dia 24 do mês são pagas entre o dia 25 e o dia 5 do mês seguinte, na conta indicada pelo criador. Um reembolso é descontado dos ganhos.',
    ]),
    ('Assistir, baixar, compartilhar', [
      'Uma compra dá o direito de assistir, não de redistribuir. Downloads e capturas de tela são reservados aos assinantes do Tidous e ao uso pessoal deles.',
      'É proibido gravar uma live ou uma chamada de vídeo e contornar as proteções do serviço.',
    ]),
    ('Mensagens', [
      'As mensagens aceitam texto, voz, figurinhas e emojis. Só os assinantes de um criador e os outros criadores podem escrever para ele.',
    ]),
    ('Responsabilidade', [
      'Cada um responde pelo que publica. O Tidous faz o possível para o serviço funcionar, sem poder prometer que ele nunca vai parar.',
    ]),
    ('Contato e mudanças', [
      'O endereço de contato, para uma dúvida, uma contestação ou um pedido de retirada de conteúdo, será indicado aqui antes da abertura ao público.',
      'Se estes termos mudarem, a data no alto da página também muda.',
    ]),
  ],
};
