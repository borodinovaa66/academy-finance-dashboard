// Shared links only. Authentication and report permissions remain in server.js.
const links = [
  ['/cabinet#daily', 'Ежедневный отчёт'],
  ['/?legacy=1', 'План-факт со стрелками'],
  ['/cabinet#budget', 'Бюджет'],
  ['/cabinet/expenses/2026-12', 'Расходы декабря'],
  ['/cabinet#overview', 'Обзор октября'],
  ['/cabinet#pnl', 'ОПиУ октября'],
  ['/cabinet#cash', 'Деньги · история'],
];

function injectFinanceNavigation(html) {
  if (html.includes('id="finance-navigation"')) return html;
  if (html.includes('id="finance-cabinet-v2"')) {
    html = html.replace(/<title>[^<]*<\/title>/, '<title>Финансовый кабинет</title>')
      .replace(/<div class="fc-demo">[\s\S]*?<\/div>/,
        '<div class="fc-demo"><strong>Исторический отчёт · октябрь 2026</strong><span>Подготовлен 16.11.2026 · актуальные поступления и остатки — в ежедневном отчёте</span></div>');
  }
  const nav = '<nav id="finance-navigation" aria-label="Все разделы финансовой платформы">' +
    links.map(([href, label]) => `<a href="${href}">${label}</a>`).join('') + '</nav>';
  html = html.replace('</head>', '<link rel="stylesheet" href="/finance-navigation.css?v=20261203-1"></head>')
    .replace(/<body(?:\s[^>]*)?>/, match => match + nav)
    .replace('</body>', '<script src="/finance-navigation.js?v=20261203-1"></script></body>');
  return html;
}

module.exports = {injectFinanceNavigation};
