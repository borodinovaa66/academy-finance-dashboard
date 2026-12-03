(() => {
  'use strict';
  const nav = document.getElementById('finance-navigation');
  if (!nav) return;
  const screens = ['overview', 'pnl', 'cash', 'daily', 'budget'];
  function sync() {
    let active = location.pathname.startsWith('/cabinet/expenses/') ? '/cabinet/expenses/2026-12' : '/?legacy=1';
    if (location.pathname === '/cabinet') {
      const requested = location.hash.slice(1);
      const screen = screens.includes(requested) ? requested : 'daily';
      if (requested !== screen) history.replaceState(null, '', '#' + screen);
      const button = document.getElementById('fc-tab-' + screen);
      if (button && button.getAttribute('aria-selected') !== 'true') button.click();
      active = '/cabinet#' + screen;
    }
    for (const link of nav.querySelectorAll('a')) {
      if (link.getAttribute('href') === active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  }
  window.addEventListener('hashchange', sync);
  // The original cabinet renderers also use replaceState for screen changes.
  const root = document.getElementById('finance-cabinet-v2');
  if (root) root.addEventListener('click', event => {
    if (event.target.closest('button[data-screen], #fc-tab-budget')) sync();
  });
  sync();
})();
