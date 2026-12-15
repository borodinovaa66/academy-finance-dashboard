const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {pnlReport,compare}=require('../src/pnl');
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'finance-pnl-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const revenues={schemaVersion:1,months:{'2026-10':{amount:1050,asOf:'08.12.2026'},'2026-11':{amount:2100,plan:2000,asOf:'08.12.2026'},'2026-12':{amount:null,plan:3000}}};
 const model={asOf:'2026-12-08',status:'preliminary',revenueGross:2100,vat:100,revenueNet:2000,operatingExpense:1000,operatingProfit:1000,otherIncome:50,taxBase:100,taxReduced:50,netProfitBase:950,netProfitReduced:1000,closedNetProfit:null,expenses:[{name:'Team',amount:700},{name:'Other',amount:300}],assumptions:['Unclosed payroll'],source:{title:'Working model',url:'https://example.com/working'}};
 const models={schemaVersion:1,months:{'2026-11':model}};
 const save=()=>{fs.writeFileSync(path.join(dir,'monthly-revenue.json'),JSON.stringify(revenues));fs.writeFileSync(path.join(dir,'pnl-months.json'),JSON.stringify(models));};save();return {dir,model,revenues,save};
}
test('P&L reconciles net revenue, period expenses and two consistently applied tax scenarios',t=>{
 const {dir}=fixture(t),r=pnlReport(dir,'2026-11','2026-12');assert.equal(r.selected.metrics.netProfitBase,950);assert.equal(r.selected.metrics.netProfitReduced,1000);assert.equal(r.selected.metrics.marginBase,47.5);assert.equal(r.selected.closedNetProfit,null);assert.equal(r.selected.status,'preliminary');assert.equal(r.selected.metrics.revenueGross,2100);assert.equal(r.comparisons.previous.revenueGross.percent,100);assert.equal(r.comparisons.previous.netProfitBase,null);assert.equal(r.comparisons.plan.revenueGross.percent,5);assert.equal(r.comparisons.yearAgo.revenueGross,null);assert.equal(r.history.length,12);
});
test('missing accrual models and December actuals stay unknown; no budget or cash substitution',t=>{
 const {dir}=fixture(t),r=pnlReport(dir,'2026-12','2026-12');assert.equal(r.selected.metrics.revenueGross,null);assert.equal(r.selected.metrics.operatingExpense,null);assert.equal(r.selected.metrics.netProfitBase,null);assert.equal(r.selected.planRevenueGross,3000);assert.equal(r.comparisons.previous.revenueGross,null);assert.equal(r.previous.month,'2026-11');assert.equal(pnlReport(dir,'2026-10','2026-12').selected.status,'revenue_only');
});
test('changed revenue invalidates the old expense/profit model rather than mixing revisions',t=>{
 const {dir,revenues,save}=fixture(t);revenues.months['2026-11'].amount=2200;save();const r=pnlReport(dir,'2026-11','2026-12');assert.equal(r.selected.status,'stale_model');assert.equal(r.selected.metrics.revenueGross,2200);assert.equal(r.selected.metrics.netProfitBase,null);
});
test('inconsistent costs withhold model and never return a falsely reconciled profit',t=>{
 const {dir,model,save}=fixture(t);model.expenses[0].amount=999;save();const r=pnlReport(dir,'2026-11','2026-12');assert.equal(r.selected.status,'invalid_model');assert.equal(r.selected.metrics.operatingExpense,null);assert.equal(r.selected.metrics.netProfitReduced,null);
});
test('different cutoff revisions suppress month growth instead of hiding a duplicate service',t=>{
 const {dir,model,revenues,save}=fixture(t);const models=JSON.parse(fs.readFileSync(path.join(dir,'pnl-months.json')));models.months['2026-10']={...model,revenueGross:1050,vat:50,revenueNet:1000,operatingProfit:0,netProfitBase:-50,netProfitReduced:0,comparisonGroup:'revision-new'};models.months['2026-11'].comparisonGroup='revision-old';fs.writeFileSync(path.join(dir,'pnl-months.json'),JSON.stringify(models));const out=pnlReport(dir,'2026-11','2026-12');assert.equal(out.comparisons.previous.netProfitBase,null);assert.equal(out.comparisons.previous.revenueGross,null);assert.match(out.comparisonWarnings.previous,/версия/);
});
test('zero/negative comparison baselines preserve money change without misleading growth percentage',()=>{
 assert.deepEqual(compare(10,0),{delta:10,percent:null});assert.deepEqual(compare(10,-5),{delta:15,percent:null});assert.equal(compare(null,20),null);assert.deepEqual(compare(0,10),{delta:-10,percent:-100});
});
test('source links are restricted to HTTPS and API output uses an aggregate allowlist',t=>{
 const {dir,model,save}=fixture(t);model.privateStaff='DO_NOT_DISCLOSE';model.expenses[0].employee='DO_NOT_DISCLOSE';model.source.url='javascript:alert(1)';save();const r=pnlReport(dir,'2026-11','2026-12');assert.doesNotMatch(JSON.stringify(r),/DO_NOT_DISCLOSE|javascript:/);assert.equal(r.selected.source.url,null);
});
test('period validation and links cannot escape supported months',t=>{
 const {dir}=fixture(t);for(const m of ['bad','2026-13','2025-12','2027-01'])assert.throws(()=>pnlReport(dir,m,'2026-12'),{statusCode:400});assert.equal(pnlReport(dir,'2026-01','2026-12').previous,null);assert.equal(pnlReport(dir,'2026-12','2026-12').next,null);
});
