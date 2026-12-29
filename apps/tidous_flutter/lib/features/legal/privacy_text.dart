// Politique de confidentialité : une seule source pour l'écran de l'application et la page web
// (web/confidentialite.html, écrite par `dart run tool/privacy_page.dart`).
// Sans dépendance à Flutter. Toute nouvelle donnée collectée par le serveur doit être ajoutée ici.

const privacyUpdated = '2026-12-29';

/// Un titre puis ses paragraphes.
typedef PrivacySection = (String, List<String>);

const privacyTitles = {
  'fr': 'Politique de confidentialité',
  'en': 'Privacy policy',
  'es': 'Política de privacidad',
  'pt': 'Política de privacidade',
};

const privacyDates = {
  'fr': 'Dernière mise à jour : 29 décembre 2026',
  'en': 'Last updated: 29 December 2026',
  'es': 'Última actualización: 29 de diciembre de 2026',
  'pt': 'Última atualização: 29 de dezembro de 2026',
};

const Map<String, List<PrivacySection>> privacySections = {
  'fr': [
    ('En bref', [
      'Tidous est une plateforme de vidéos et de photos réservée aux personnes de 18 ans et plus. Cette page dit quelles données nous gardons, pourquoi, et ce que vous pouvez faire.',
      'Nous ne vendons pas vos données et nous n’utilisons aujourd’hui aucun outil de publicité ni de mesure d’audience.',
    ]),
    ('Ce que vous nous donnez', [
      'Votre compte : adresse e-mail, pseudo, nom affiché, date de naissance (pour vérifier que vous avez 18 ans) et mot de passe. Le mot de passe est gardé sous une forme qui ne permet pas de le relire.',
      'Si vous choisissez « Continuer avec Google », Google nous transmet votre adresse e-mail et un identifiant de ce compte Google. Nous ne recevons pas votre mot de passe Google.',
      'Si vous êtes créateur : nom légal, date de naissance et pièce d’identité, la vôtre et celle des personnes filmées. Seuls les administrateurs les consultent et chaque consultation est enregistrée.',
      'Ce que vous faites : publications, stories, commentaires, mentions J’aime, abonnements, enregistrements, historique de visionnage, commandes privées et signalements.',
      'Vos achats : montant, date et objet. Tidous n’enregistre aucun numéro de carte bancaire. Un créateur indique le compte sur lequel il veut être payé (MonCash, NatCash, banque, Western Union ou autre).',
    ]),
    ('Vos messages', [
      'Les messages écrits et vocaux sont chiffrés sur votre appareil : Tidous ne peut pas les lire. Nous voyons seulement qui écrit à qui et à quel moment.',
      'Si vous signalez un message, son texte est envoyé à l’équipe avec le signalement.',
      'La clé de vos conversations est sauvegardée chiffrée par votre mot de passe de messagerie, que nous ne connaissons pas.',
    ]),
    ('Données techniques', [
      'Votre adresse IP sert à estimer votre pays, pour afficher la bonne devise, et à bloquer les robots. Notre base de données n’en garde qu’une empreinte illisible. Notre hébergeur peut garder des journaux techniques.',
      'Nous gardons la description de votre navigateur ou de votre téléphone pour la liste de vos appareils connectés.',
      'Si vous autorisez les notifications dans l’application ou sur le site, nous gardons un identifiant de notification de votre téléphone ou de votre navigateur.',
    ]),
    ('Cookies et données sur votre appareil', [
      'Un cookie de connexion (30 jours au plus) et un cookie qui retient votre choix sur les cookies (180 jours).',
      'Sur votre appareil : la langue choisie, l’icône choisie, le fait que vous êtes connecté et vos clés de messagerie.',
    ]),
    ('Qui peut voir quoi', [
      'Les autres comptes voient votre pseudo, votre nom affiché, votre présentation, vos publications publiques et vos commentaires. Votre profil montre aussi le mois de votre inscription et le nombre de vos publications, de vos fans, des mentions J’aime reçues et des comptes que vous suivez. Ils ne voient jamais votre adresse e-mail ni votre date de naissance.',
      'L’équipe de modération voit les contenus signalés.',
      'Nos prestataires techniques traitent les données pour faire fonctionner le service : Vercel (hébergement), Neon (base de données, située aux États-Unis), Bunny (vidéos et fichiers), LiveKit (directs et appels vidéo : l’image et le son passent par ses serveurs, Tidous ne les enregistre pas), Google Firebase (notifications sur le téléphone : leur texte court passe par ses serveurs) et le service de notification de votre navigateur pour celles du site (Google, Mozilla, Apple ou Microsoft, qui ne peut pas lire leur texte). Votre navigateur télécharge certains caractères, comme les émoticônes, chez Google (Google Fonts). Les paiements par MonCash, NatCash ou carte passent par Pay’m (PlopPlop) : il reçoit le montant et un numéro de commande. Vos informations de paiement se saisissent sur ses pages (Square pour la carte) ; Tidous ne les conserve pas.',
    ]),
    ('Combien de temps', [
      'Vos données sont gardées tant que votre compte existe. Une publication supprimée est retirée du site aussitôt, et ses fichiers (vidéo, photo, vignette) sont effacés du stockage 30 jours plus tard, sauf si elle a été signalée ou retirée par la modération : une copie est alors conservée pour répondre au signalement ou à la loi.',
      'Les achats et le journal des actions de l’équipe sont gardés pour la comptabilité et la sécurité.',
      'Quand vous supprimez votre compte, votre nom, votre e-mail, votre date de naissance, votre historique, vos clés de messagerie et les messages que vous avez envoyés sont effacés ; votre photo de profil et votre bannière sont effacées ; vos publications et commentaires ne sont plus montrés.',
      'Restent alors : les achats et le registre des revenus (comptabilité), les pièces d’identité des créateurs et des personnes filmées, les descriptions des publications (obligations légales), les contenus et messages signalés ou retirés par la modération. Les fichiers de vos autres publications sont effacés du stockage après 30 jours. Des copies de secours de la base peuvent garder les données effacées quelques jours.',
    ]),
    ('Vos choix', [
      'Vous pouvez modifier votre profil et votre mot de passe, effacer votre historique, déconnecter vos appareils, bloquer un compte, signaler un contenu et supprimer votre compte dans les Paramètres.',
      'Vous pouvez aussi demander une copie de vos données ou leur correction. Écrivez-nous depuis la page « Nous contacter », avec ou sans compte. Vos messages à l’équipe (et l’adresse e-mail donnée sans compte) sont gardés un an après avoir été classés.',
    ]),
    ('Mineurs', [
      'Tidous est interdit aux moins de 18 ans. Tout contenu montrant un mineur doit être signalé : ces signalements passent en premier.',
    ]),
    ('Changements', [
      'Si cette politique change, la date en haut de la page change aussi.',
    ]),
  ],
  'en': [
    ('In short', [
      'Tidous is a video and photo platform for people aged 18 and over. This page says what data we keep, why, and what you can do.',
      'We do not sell your data and we do not currently use any advertising or audience measurement tool.',
    ]),
    ('What you give us', [
      'Your account: email address, username, display name, date of birth (to check you are 18) and password. The password is stored in a form that cannot be read back.',
      'If you choose “Continue with Google”, Google sends us your email address and an identifier for that Google account. We never receive your Google password.',
      'If you are a creator: legal name, date of birth and ID document, yours and those of the people filmed. Only administrators view them and each view is recorded.',
      'What you do: publications, stories, comments, likes, subscriptions, saved items, watch history, private orders and reports.',
      'Your purchases: amount, date and item. Tidous never stores a bank card number. A creator gives the account they want to be paid on (MonCash, NatCash, bank, Western Union or other).',
    ]),
    ('Your messages', [
      'Text and voice messages are encrypted on your device: Tidous cannot read them. We only see who writes to whom and when.',
      'If you report a message, its text is sent to the team with the report.',
      'The key to your conversations is backed up encrypted with your messaging password, which we do not know.',
    ]),
    ('Technical data', [
      'Your IP address is used to estimate your country, to show the right currency, and to block bots. Our database only keeps an unreadable fingerprint of it. Our host may keep technical logs.',
      'We keep the description of your browser or phone for the list of your signed-in devices.',
      'If you allow notifications in the app or on the website, we keep a notification identifier for your phone or your browser.',
    ]),
    ('Cookies and data on your device', [
      'A sign-in cookie (30 days at most) and a cookie that remembers your cookie choice (180 days).',
      'On your device: the chosen language, the chosen icon, the fact that you are signed in and your messaging keys.',
    ]),
    ('Who can see what', [
      'Other accounts see your username, display name, bio, public publications and comments. Your profile also shows the month you joined and how many publications, fans, likes received and followed accounts you have. They never see your email address or date of birth.',
      'The moderation team sees reported content.',
      'Our technical providers process data to run the service: Vercel (hosting), Neon (database, located in the United States), Bunny (videos and files), LiveKit (lives and video calls: picture and sound go through its servers, Tidous does not record them), Google Firebase (phone notifications: their short text goes through its servers) and your browser’s notification service for website notifications (Google, Mozilla, Apple or Microsoft, which cannot read their text). Your browser downloads some characters, such as emoji, from Google (Google Fonts). Payments by MonCash, NatCash or card go through Pay’m (PlopPlop): it receives the amount and an order number. You enter your payment details on its pages (Square for cards); Tidous does not keep them.',
    ]),
    ('How long', [
      'Your data is kept as long as your account exists. A deleted publication is removed from the site at once, and its files (video, photo, thumbnail) are erased from storage 30 days later, unless it was reported or removed by moderation: a copy is then kept to answer the report or the law.',
      'Purchases and the log of team actions are kept for accounting and security.',
      'When you delete your account, your name, email address, date of birth, history, messaging keys and the messages you sent are erased; your profile photo and banner are erased; your publications and comments are no longer shown.',
      'What remains: purchases and the earnings ledger (accounting), ID documents of creators and people filmed, publication descriptions (legal duties), content and messages reported or removed by moderation. The files of your other publications are erased from storage after 30 days. Backup copies of the database may keep erased data for a few days.',
    ]),
    ('Your choices', [
      'You can edit your profile and password, clear your history, sign your devices out, block an account, report content and delete your account in Settings.',
      'You can also ask for a copy of your data or its correction. Write to us from the “Contact us” page, with or without an account. Your messages to the team (and the email address given without an account) are kept for one year after they are closed.',
    ]),
    ('Minors', [
      'Tidous is forbidden to people under 18. Any content showing a minor must be reported: these reports are handled first.',
    ]),
    ('Changes', [
      'If this policy changes, the date at the top of the page changes too.',
    ]),
  ],
  'es': [
    ('En resumen', [
      'Tidous es una plataforma de videos y fotos reservada a mayores de 18 años. Esta página dice qué datos guardamos, por qué y qué puede hacer usted.',
      'No vendemos sus datos y hoy no usamos ninguna herramienta de publicidad ni de medición de audiencia.',
    ]),
    ('Lo que usted nos da', [
      'Su cuenta: correo electrónico, seudónimo, nombre visible, fecha de nacimiento (para comprobar que tiene 18 años) y contraseña. La contraseña se guarda de forma que no puede volver a leerse.',
      'Si elige «Continuar con Google», Google nos envía su correo electrónico y un identificador de esa cuenta de Google. Nunca recibimos su contraseña de Google.',
      'Si es creador: nombre legal, fecha de nacimiento y documento de identidad, el suyo y el de las personas filmadas. Solo los administradores los consultan y cada consulta queda registrada.',
      'Lo que usted hace: publicaciones, historias, comentarios, «me gusta», suscripciones, guardados, historial, pedidos privados y denuncias.',
      'Sus compras: importe, fecha y objeto. Tidous no guarda ningún número de tarjeta bancaria. Un creador indica la cuenta en la que quiere cobrar (MonCash, NatCash, banco, Western Union u otro).',
    ]),
    ('Sus mensajes', [
      'Los mensajes escritos y de voz se cifran en su dispositivo: Tidous no puede leerlos. Solo vemos quién escribe a quién y cuándo.',
      'Si denuncia un mensaje, su texto se envía al equipo con la denuncia.',
      'La clave de sus conversaciones se guarda cifrada con su contraseña de mensajería, que no conocemos.',
    ]),
    ('Datos técnicos', [
      'Su dirección IP sirve para estimar su país, mostrar la moneda correcta y bloquear robots. Nuestra base de datos solo guarda una huella ilegible. Nuestro proveedor de alojamiento puede conservar registros técnicos.',
      'Guardamos la descripción de su navegador o teléfono para la lista de sus dispositivos conectados.',
      'Si permite las notificaciones en la aplicación, guardamos un identificador de notificación de su teléfono.',
    ]),
    ('Cookies y datos en su dispositivo', [
      'Una cookie de conexión (30 días como máximo) y una cookie que recuerda su elección sobre las cookies (180 días).',
      'En su dispositivo: el idioma elegido, el icono elegido, el hecho de estar conectado y sus claves de mensajería.',
    ]),
    ('Quién puede ver qué', [
      'Las otras cuentas ven su seudónimo, su nombre visible, su presentación, sus publicaciones públicas y sus comentarios. Su perfil muestra también el mes de su inscripción y el número de sus publicaciones, de sus fans, de los Me gusta recibidos y de las cuentas que sigue. Nunca ven su correo ni su fecha de nacimiento.',
      'El equipo de moderación ve los contenidos denunciados.',
      'Nuestros proveedores técnicos tratan los datos para que el servicio funcione: Vercel (alojamiento), Neon (base de datos, en Estados Unidos), Bunny (videos y archivos), LiveKit (directos y videollamadas: la imagen y el sonido pasan por sus servidores, Tidous no los graba), Google Firebase (notificaciones en el teléfono: su texto corto pasa por sus servidores) y el servicio de notificaciones de su navegador para las del sitio (Google, Mozilla, Apple o Microsoft, que no puede leer su texto). Su navegador descarga algunos caracteres, como los emojis, desde Google (Google Fonts). Los pagos con MonCash, NatCash o tarjeta pasan por Pay’m (PlopPlop): recibe el importe y un número de pedido. Sus datos de pago se introducen en sus páginas (Square para la tarjeta); Tidous no los conserva.',
    ]),
    ('Cuánto tiempo', [
      'Sus datos se guardan mientras exista su cuenta. Una publicación eliminada se retira del sitio de inmediato y sus archivos (vídeo, foto, miniatura) se borran del almacenamiento 30 días después, salvo si fue denunciada o retirada por la moderación: en ese caso se conserva una copia para responder a la denuncia o a la ley.',
      'Las compras y el registro de acciones del equipo se guardan por contabilidad y seguridad.',
      'Cuando elimina su cuenta, se borran su nombre, correo, fecha de nacimiento, historial, claves de mensajería y los mensajes que envió; su foto de perfil y su portada se borran; sus publicaciones y comentarios dejan de mostrarse.',
      'Se conservan: las compras y el registro de ingresos (contabilidad), los documentos de identidad de los creadores y de las personas filmadas, las descripciones de las publicaciones (obligaciones legales), los contenidos y mensajes denunciados o retirados por la moderación. Los archivos de sus demás publicaciones se borran del almacenamiento a los 30 días. Las copias de seguridad de la base pueden conservar los datos borrados unos días.',
    ]),
    ('Sus opciones', [
      'Puede modificar su perfil y su contraseña, borrar su historial, desconectar sus dispositivos, bloquear una cuenta, denunciar un contenido y eliminar su cuenta en Ajustes.',
      'También puede pedir una copia de sus datos o su corrección. Escríbanos desde la página «Contáctenos», con o sin cuenta. Sus mensajes al equipo (y el correo indicado sin cuenta) se conservan un año después de archivados.',
    ]),
    ('Menores', [
      'Tidous está prohibido a menores de 18 años. Todo contenido que muestre a un menor debe denunciarse: esas denuncias se tratan primero.',
    ]),
    ('Cambios', [
      'Si esta política cambia, también cambia la fecha en la parte superior de la página.',
    ]),
  ],
  'pt': [
    ('Em resumo', [
      'O Tidous é uma plataforma de vídeos e fotos reservada a maiores de 18 anos. Esta página diz que dados guardamos, por quê e o que você pode fazer.',
      'Não vendemos os seus dados e hoje não usamos nenhuma ferramenta de publicidade nem de medição de audiência.',
    ]),
    ('O que você nos fornece', [
      'Sua conta: e-mail, nome de usuário, nome exibido, data de nascimento (para verificar que tem 18 anos) e senha. A senha é guardada de forma que não pode ser lida de volta.',
      'Se você escolher “Continuar com o Google”, o Google nos envia seu e-mail e um identificador dessa conta do Google. Nunca recebemos sua senha do Google.',
      'Se você é criador: nome legal, data de nascimento e documento de identidade, o seu e o das pessoas filmadas. Só os administradores os consultam e cada consulta é registrada.',
      'O que você faz: publicações, stories, comentários, curtidas, assinaturas, itens salvos, histórico, pedidos privados e denúncias.',
      'Suas compras: valor, data e objeto. O Tidous não guarda nenhum número de cartão bancário. O criador indica a conta em que quer receber (MonCash, NatCash, banco, Western Union ou outro).',
    ]),
    ('Suas mensagens', [
      'As mensagens escritas e de voz são criptografadas no seu aparelho: o Tidous não pode lê-las. Vemos apenas quem escreve a quem e quando.',
      'Se você denunciar uma mensagem, o texto dela é enviado à equipe com a denúncia.',
      'A chave das suas conversas é salva criptografada com a sua senha de mensagens, que não conhecemos.',
    ]),
    ('Dados técnicos', [
      'Seu endereço IP serve para estimar o seu país, mostrar a moeda certa e bloquear robôs. Nosso banco de dados guarda apenas uma impressão ilegível. Nossa hospedagem pode manter registros técnicos.',
      'Guardamos a descrição do seu navegador ou telefone para a lista dos seus aparelhos conectados.',
      'Se você permitir as notificações no aplicativo, guardamos um identificador de notificação do seu telefone.',
    ]),
    ('Cookies e dados no seu aparelho', [
      'Um cookie de conexão (30 dias no máximo) e um cookie que lembra a sua escolha sobre cookies (180 dias).',
      'No seu aparelho: o idioma escolhido, o ícone escolhido, o fato de estar conectado e as suas chaves de mensagens.',
    ]),
    ('Quem pode ver o quê', [
      'As outras contas veem o seu nome de usuário, nome exibido, apresentação, publicações públicas e comentários. O seu perfil mostra também o mês da sua inscrição e o número das suas publicações, dos seus fãs, das curtidas recebidas e das contas que você segue. Nunca veem o seu e-mail nem a sua data de nascimento.',
      'A equipe de moderação vê os conteúdos denunciados.',
      'Nossos fornecedores técnicos tratam os dados para o serviço funcionar: Vercel (hospedagem), Neon (banco de dados, nos Estados Unidos), Bunny (vídeos e arquivos), LiveKit (lives e chamadas de vídeo: a imagem e o som passam pelos servidores dele, o Tidous não os grava), Google Firebase (notificações no telefone: o texto curto delas passa pelos servidores dele) e o serviço de notificações do seu navegador para as do site (Google, Mozilla, Apple ou Microsoft, que não consegue ler o texto). Seu navegador baixa alguns caracteres, como os emojis, do Google (Google Fonts). Os pagamentos por MonCash, NatCash ou cartão passam pelo Pay’m (PlopPlop): ele recebe o valor e um número de pedido. Os dados de pagamento são digitados nas páginas dele (Square para o cartão); o Tidous não os guarda.',
    ]),
    ('Por quanto tempo', [
      'Seus dados são guardados enquanto a sua conta existir. Uma publicação apagada é retirada do site na hora, e seus arquivos (vídeo, foto, miniatura) são apagados do armazenamento 30 dias depois, salvo se ela tiver sido denunciada ou retirada pela moderação: nesse caso uma cópia é conservada para responder à denúncia ou à lei.',
      'As compras e o registro das ações da equipe são guardados para contabilidade e segurança.',
      'Quando você exclui a conta, são apagados o seu nome, e-mail, data de nascimento, histórico, chaves de mensagens e as mensagens que você enviou; sua foto de perfil e sua capa são apagadas; suas publicações e comentários deixam de ser mostrados.',
      'Permanecem: as compras e o registro de ganhos (contabilidade), os documentos de identidade dos criadores e das pessoas filmadas, as descrições das publicações (obrigações legais), os conteúdos e mensagens denunciados ou retirados pela moderação. Os arquivos das suas outras publicações são apagados do armazenamento após 30 dias. Cópias de segurança do banco podem conservar os dados apagados por alguns dias.',
    ]),
    ('Suas escolhas', [
      'Você pode editar o perfil e a senha, apagar o histórico, desconectar os aparelhos, bloquear uma conta, denunciar um conteúdo e excluir a sua conta nas Configurações.',
      'Você também pode pedir uma cópia dos seus dados ou a correção deles. Escreva para nós pela página “Fale conosco”, com ou sem conta. Suas mensagens para a equipe (e o e-mail informado sem conta) são guardadas por um ano depois de arquivadas.',
    ]),
    ('Menores', [
      'O Tidous é proibido a menores de 18 anos. Todo conteúdo que mostre um menor deve ser denunciado: essas denúncias são tratadas primeiro.',
    ]),
    ('Mudanças', [
      'Se esta política mudar, a data no alto da página também muda.',
    ]),
  ],
};
