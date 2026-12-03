'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');

function readExpenseReview(dir, month, budget, visibleExpense, role) {
  const file = path.join(dir, 'expense-review-' + month + '.json');
  if (!fs.existsSync(file)) return null;
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > 2 * 1024 * 1024) return {state: 'unavailable'};
  let review;
  try { review = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { return {state: 'unavailable'}; }
  if (review?.schemaVersion !== 1 || review.month !== month || !Array.isArray(review.cases) || !review.rows) return {state: 'unavailable'};
  const hash = createHash('sha256').update(JSON.stringify(budget)).digest('hex');
  if (hash !== review.budgetHash) return {state: 'outdated', asOf: review.asOf};

  const rows = {};
  function collect(node) {
    if (node.row && Object.hasOwn(review.rows, node.id)) rows[node.id] = review.rows[node.id];
    for (const child of node.children || []) collect(child);
  }
  collect(visibleExpense);
  const cases = review.cases.filter(c => !c.ownerOnly || role === 'owner').map(c => {
    const refs = c.refs.filter(id => Object.hasOwn(rows, id));
    // Amounts for a subset of private payroll rows must not escape through a case.
    // The payroll-wide charges total is already visible in the aggregate breakdown.
    const charges = c.id === 'payroll-charges' ? visibleExpense.children.find(n => n.id === 'payroll')?.breakdown?.[3] : null;
    return {...c, refs, base: refs.length === c.refs.length ? c.base : (charges ?? null)};
  });
  const result = {state: 'ready', asOf: review.asOf, totalRows: review.totalRows, confirmed: review.confirmed, cases, rows};
  const plan=review.automationPlan;
  if (Array.isArray(plan?.groups) && plan.scope?.totals && plan.scope?.counts && plan.first && plan.sources) {
    // Only role-neutral narrative and company-level figures are shared. Personnel
    // activities stay on the already filtered rows. No per-process payroll subtotals.
    const {scope, groups, sources, first} = plan;
    const groupFields = ['id','title','phase','owner','exercise','reuse','effort','test','limit','cash','kind','sources','rank','feasibility'];
    result.automationPlan = {
      scope: {total:scope.total, count:scope.count, totals:scope.totals, counts:scope.counts, payrollCharges:scope.payrollCharges, payrollNote:scope.payrollNote},
      first: {id:first.id, title:first.title, why:first.why, payrollPilot:first.payrollPilot},
      groups: groups.map(group => Object.fromEntries(groupFields.map(key => [key, group[key]]))),
      sources
    };
  }
  return result;
}

module.exports = {readExpenseReview};
