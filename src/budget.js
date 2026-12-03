const fs = require('node:fs');
const path = require('node:path');
const {generationFile,syncStatus,syncNote}=require('./budget-generation');
const {readMonthlyFile}=require('./monthly-data');
const {readExpenseReview}=require('./expense-review');

function validateBudgetSnapshot(data) {
  if (data?.schemaVersion !== 1 || !data.months || typeof data.months !== 'object') throw new Error('Invalid budget schema');
  for (const [month, report] of Object.entries(data.months)) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Invalid budget month');
    const ids = new Set();
    function walk(node, depth = 0) {
      if (!node || depth > 12 || typeof node.id !== 'string' || typeof node.name !== 'string') throw new Error('Invalid budget node');
      if (ids.has(node.id)) throw new Error('Duplicate budget node ID');
      ids.add(node.id);
      if (node.amount === null) {
        if (!node.unknown || node.children?.length) throw new Error('Unknown amount must remain an explicit unknown leaf');
        return 0;
      }
      if (typeof node.amount !== 'number' || !Number.isFinite(node.amount) || node.amount < 0 || Math.abs(node.amount * 100 - Math.round(node.amount * 100)) > 0.0001) throw new Error('Invalid budget amount');
      if (node.source?.url) {
        let url;
        try { url = new URL(node.source.url); } catch { throw new Error('Invalid budget source URL'); }
        if (url.protocol !== 'https:' || !['docs.google.com', 'drive.google.com','bi.mednikova.com'].includes(url.hostname)) throw new Error('Unsafe budget source');
      }
      const amount = Math.round(node.amount * 100);
      if (node.children) {
        if (!Array.isArray(node.children)) throw new Error('Invalid budget children');
        const sum = node.children.reduce((total, child) => total + walk(child, depth + 1), 0);
        if (sum !== amount) throw new Error(`Budget sum mismatch at ${node.id}`);
      }
      return amount;
    }
    walk(report.income); walk(report.expense);
  }
  return data;
}

function readBudget(privateDir, month, role) {
  if (!['owner', 'accountant', 'viewer'].includes(role)) throw Object.assign(new Error('Недостаточно прав'), {statusCode: 403});
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw Object.assign(new Error('Некорректный месяц'), {statusCode: 400});
  const file = generationFile(privateDir, 'budget-explorer.json');
  const monthly=validateBudgetSnapshot(readMonthlyFile(privateDir,'monthly-budgets.json'));
  const legacy=!monthly.months[month]&&fs.existsSync(file)?validateBudgetSnapshot(JSON.parse(fs.readFileSync(file,'utf8'))):{months:{}};
  const report = monthly.months[month]||legacy.months[month];
  if (!report) return null;
  function visible(node) {
    if (role !== 'owner' && node.personalDetail) {
      const {children, source, formula, ...aggregate} = node;
      return {...aggregate, restricted: true, detail: 'Персональная детализация доступна собственнику. В этом представлении показан итог группы.'};
    }
    return {...node, ...(node.children ? {children: node.children.map(visible)} : {})};
  }
  const expense = visible(report.expense);
  const review = readExpenseReview(privateDir, month, report.expense, expense, role);
  return {...report, notes:report.notes?.map(note=>note.startsWith('Сайт автоматически читает источники')?syncNote:note),month, income: visible(report.income), expense, ...(review ? {review} : {}), personalDetailVisible: role === 'owner',sync:monthly.months[month]?{state:'snapshot',checkedAt:report.capturedAt||report.asOf,sourceUrl:report.sourceUrl}:syncStatus(privateDir)};
}

function injectBudgetAssets(html) {
  if (html.includes('id="cabinet-budget-module"')) return html;
  return html.replace('</head>', '<link rel="stylesheet" href="/cabinet-budget.css?v=20261117-sync2"><link rel="stylesheet" href="/expense-review.css?v=1"></head>')
    .replace('</body>', '<script src="/expense-review.js?v=1"></script><script id="cabinet-budget-module" src="/cabinet-budget.js?v=20261203-review"></script></body>');
}

module.exports = {validateBudgetSnapshot, readBudget, injectBudgetAssets};
