// Shared links only. Authentication and report permissions remain in server.js.
const links = [
  ['/cabinet#daily', 'Ежедневный отчёт'],
  ['/cabinet#budget', 'Бюджет'],
  ['/cabinet#expenses', 'Расходы'],
  ['/cabinet#overview', 'Обзор'],
  ['/cabinet#pnl', 'ОПиУ'],
  ['/cabinet#cash', 'Деньги'],
];

function injectFinanceNavigation(html) {
  if (html.includes('id="finance-navigation"')) return html;
  if (html.includes('id="finance-cabinet-v2"')) {
    html = html.replace(/<title>[^<]*<\/title>/, '<title>Финансовый кабинет</title>')
      .replace(/<div class="fc-demo">[\s\S]*?<\/div>/,
        '<div class="fc-demo"><strong>Исторический отчёт · октябрь 2026</strong><span>Подготовлен 16.11.2026 · актуальные поступления и остатки — в ежедневном отчёте</span></div>')
      .replace(/<footer class="fc-foot">[\s\S]*?<\/footer>/,'<footer class="fc-foot">Даты данных и режим обновления указаны у источников каждого раздела. Банковские движения и начисленная прибыль рассчитываются отдельно.</footer>');
  }
  const current=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit'}).format(new Date());
  const options=[];for(let year=2026;year<=Number(current.slice(0,4));year++)for(let month=1;month<=12;month++){
    const value=year+'-'+String(month).padStart(2,'0');if(value>current)break;
    const label=new Intl.DateTimeFormat('ru-RU',{year:'numeric',month:'long',timeZone:'UTC'}).format(new Date(value+'-01T00:00:00Z'));
    options.push(`<option value="${value}"${value===current?' selected':''}>${label}</option>`);
  }
  const nav = '<nav id="finance-navigation" aria-label="Все разделы финансовой платформы"><label class="finance-period">Месяц отчёта<select id="finance-month">'+options.join('')+'</select></label>' +
    links.map(([href, label]) => `<a href="${href}">${label}</a>`).join('') + '</nav>';
  html = html.replace('</head>', '<link rel="stylesheet" href="/finance-navigation.css?v=20261203-unified"></head>')
    .replace(/<body(?:\s[^>]*)?>/, match => match + nav)
    .replace('</body>', '<script src="/cabinet-monthly.js?v=20261203-unified"></script><script src="/finance-navigation.js?v=20261203-unified"></script></body>');
  return html;
}

module.exports = {injectFinanceNavigation};
