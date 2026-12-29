(function () {
  var texts = {
    en: ['This page does not exist', 'The address is mistyped, or the page has been removed.', 'Back to the home page'],
    es: ['Esta página no existe', 'La dirección está mal escrita o la página se ha retirado.', 'Volver al inicio'],
    pt: ['Esta página não existe', 'O endereço está errado ou a página foi removida.', 'Voltar ao início']
  };
  var code = null;
  try { code = localStorage.getItem('tidous.lang'); } catch (e) {}
  code = code || (navigator.language || 'fr').slice(0, 2);
  var t = texts[code];
  if (!t) return;
  document.documentElement.lang = code;
  ['title', 'text', 'home'].forEach(function (id, i) { document.getElementById(id).textContent = t[i]; });
})();
