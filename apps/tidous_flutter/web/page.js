(function () {
  function show(code) {
    document.querySelectorAll('section').forEach(function (s) { s.hidden = s.lang !== code; });
    document.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.lang === code); });
    document.documentElement.lang = code;
  }
  var saved = null;
  try { saved = localStorage.getItem('tidous.lang'); } catch (e) {}
  var code = location.hash.slice(1) || saved || (navigator.language || 'fr').slice(0, 2);
  show(['fr', 'en', 'es', 'pt'].indexOf(code) < 0 ? 'fr' : code);
  document.querySelectorAll('button').forEach(function (b) { b.onclick = function () { show(b.dataset.lang); }; });
})();
