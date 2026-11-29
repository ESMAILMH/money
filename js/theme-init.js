/* Runs before first paint: applies the saved theme so dark-mode users never see a white flash. */
(function () {
  try {
    var prefs = JSON.parse(localStorage.getItem('wayn-msha:prefs') || '{}');
    if (prefs.theme === 'light' || prefs.theme === 'dark') document.documentElement.dataset.theme = prefs.theme;
  } catch (e) { /* storage unavailable */ }
})();
