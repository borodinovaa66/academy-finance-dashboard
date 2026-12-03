const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {readBudget}=require('../src/budget'),{readCashPlan}=require('../src/cash-plan'),{monthlyReport}=require('../src/monthly');
function fixture(t,month='2026-12',target=100){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'finance-months-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const r={asOf:'2026-12-03',version:'BI synthetic fixture',sourceKind:'bi_export',sourceUrl:'https://bi.mednikova.com/budgets/consolidation?periodId=123',income:{id:'income',name:'Income',amount:target,...(target===null?{unknown:true}:{})},expense:{id:'expense',name:'Expense',amount:50,children:[{id:'pay',name:'Payroll',amount:50,personalDetail:true,children:[{id:'person',name:'PRIVATE_PERSON_SENTINEL',amount:50}]}]},cashTarget:{kind:'cash_receipts_target',total:target,rows:target===null?[]:[{name:'Target',amount:target,kind:'unallocated'}]},expenseBlocks:[{name:'Payroll',amount:50}],notes:[]};
 fs.writeFileSync(path.join(dir,'monthly-budgets.json'),JSON.stringify({schemaVersion:1,months:{[month]:r}}));return {dir,r};}
test('new monthly budget takes precedence, with role-filtered payroll and one cash target',t=>{const {dir}=fixture(t);fs.writeFileSync(path.join(dir,'budget-explorer.json'),'broken old source');
 assert.match(JSON.stringify(readBudget(dir,'2026-12','owner')),/PRIVATE_PERSON_SENTINEL/);
 for(const role of ['viewer','accountant'])assert.doesNotMatch(JSON.stringify(readBudget(dir,'2026-12',role)),/PRIVATE_PERSON_SENTINEL/);
 assert.equal(readCashPlan(dir,'2026-12').income.total,100);assert.equal(readCashPlan(dir,'2026-12').expense.total,50);
});
test('unfilled income plan is unknown and a missing month does not reuse another month',t=>{const {dir}=fixture(t,'2026-09',null);assert.equal(readCashPlan(dir,'2026-09').income.total,null);assert.equal(readBudget(dir,'2026-01','owner'),null);assert.equal(readCashPlan(dir,'2026-01'),null);});
test('monthly summary keeps revenue and cash separate and never invents closed profit',t=>{const {dir}=fixture(t);fs.writeFileSync(path.join(dir,'monthly-revenue.json'),JSON.stringify({schemaVersion:1,months:{'2026-01':{amount:123,asOf:'2026-11-16'}}}));
 const r=monthlyReport(null,dir,'2026-01');assert.equal(r.revenue.amount,123);assert.equal(r.bank.totals,null);assert.equal(r.netProfit,null);assert.equal(r.budget,null);
 const d=monthlyReport(null,dir,'2026-12');assert.equal(d.revenue,null);assert.equal(d.budget.income.total,100);
});
test('inconsistent monthly target does not become an indicator plan',t=>{const {dir,r}=fixture(t);r.cashTarget.total=999;fs.writeFileSync(path.join(dir,'monthly-budgets.json'),JSON.stringify({schemaVersion:1,months:{'2026-12':r}}));assert.throws(()=>readCashPlan(dir,'2026-12'));});
