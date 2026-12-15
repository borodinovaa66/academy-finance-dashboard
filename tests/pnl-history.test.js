const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {pnlReport}=require('../src/pnl');
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pnl-history-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.writeFileSync(path.join(dir,'monthly-revenue.json'),JSON.stringify({schemaVersion:1,months:{'2026-03':{amount:1200},'2026-04':{amount:2000},'2026-05':{amount:2200}}}));
 const primary={kind:'dividend_proxy',methodKey:'olga_hybrid',asOf:'2026-10-22',income:1000,operatingExpense:600,taxes:100,totalExpense:700,result:300,expenseRows:[{name:'Suppliers',amount:600}],source:{title:'Historical calculation',url:'https://example.com/source'},notes:['Mixed cash/accrual basis']};
 const dividend={income:1000,expense:600,taxes:100,result:300,paidRecorded:null,paidVerified:false,remainingPayable:null,asOf:'2026-10-22',source:primary.source,method:'Mixed basis'};
 const data={schemaVersion:1,months:{'2026-03':{primary,dividends:dividend},'2026-04':{primary:{...primary,kind:'onec_report',methodKey:'onec_main',income:1500,result:800},dividends:{...dividend,paidRecorded:20000000}},'2026-05':{primary:{...primary,kind:'onec_report',methodKey:'onec_main',income:1700,result:1000}}}};
 const save=()=>fs.writeFileSync(path.join(dir,'pnl-history.json'),JSON.stringify(data));save();return {dir,data,save};
}
test('historical report keeps its complete revenue/expense basis separate from product gross revenue',t=>{
 const {dir}=fixture(t),s=pnlReport(dir,'2026-04','2026-12').selected;assert.equal(s.status,'source_report');assert.equal(s.reported.income,1500);assert.equal(s.reported.totalExpense,700);assert.equal(s.reported.result,800);assert.equal(s.metrics.revenueGross,2000);assert.equal(s.metrics.netProfitBase,null);assert.equal(s.closedNetProfit,null);
});
test('dividend proxy is explicit, unpaid blanks are unknown and recorded transfers never become payable',t=>{
 const {dir}=fixture(t),s=pnlReport(dir,'2026-03','2026-12').selected;assert.equal(s.status,'historical_proxy');assert.equal(s.reported.kind,'dividend_proxy');assert.equal(s.dividends.paidRecorded,null);assert.equal(s.dividends.remainingPayable,null);assert.equal(s.dividends.paidVerified,false);
 const april=pnlReport(dir,'2026-04','2026-12').selected;assert.equal(april.dividends.paidRecorded,20000000);assert.equal(april.dividends.paidVerified,false);
});
test('result comparisons require matching reporting methods; product revenue comparisons remain independent',t=>{
 const {dir}=fixture(t),apr=pnlReport(dir,'2026-04','2026-12'),may=pnlReport(dir,'2026-05','2026-12');assert.equal(apr.comparisons.reported.previous.result,null);assert.ok(apr.comparisonWarnings.previous);assert.deepEqual(may.comparisons.reported.previous.result,{delta:200,percent:25});assert.equal(apr.comparisons.previous.revenueGross.percent,66.67);
});
test('bad arithmetic withholds historical numbers instead of displaying inconsistent profit',t=>{
 const {dir,data,save}=fixture(t);data.months['2026-04'].primary.result=900;save();const s=pnlReport(dir,'2026-04','2026-12').selected;assert.equal(s.reported,null);assert.equal(s.status,'invalid_history');assert.equal(s.dividends.result,300);
});
test('aggregate allowlist omits private fields, unsafe links and unverified payable claims',t=>{
 const {dir,data,save}=fixture(t);const s=data.months['2026-03'];s.primary.staff='PRIVATE';s.primary.expenseRows[0].employee='PRIVATE';s.primary.source.url='javascript:bad';s.dividends.remainingPayable=123;s.dividends.paidVerified=true;s.dividends.password='PRIVATE';save();const out=pnlReport(dir,'2026-03','2026-12');assert.doesNotMatch(JSON.stringify(out),/PRIVATE|javascript:/);assert.equal(out.selected.dividends.remainingPayable,null);assert.equal(out.selected.dividends.paidVerified,false);
});
test('unknown and object-valued source types cannot pass validation or leak nested data',t=>{
 const {dir,data,save}=fixture(t);for(const kind of ['unknown',{staff:'PRIVATE_SENTINEL'}]){data.months['2026-03'].primary.kind=kind;delete data.months['2026-03'].primary.methodKey;save();const out=pnlReport(dir,'2026-03','2026-12');assert.equal(out.selected.status,'invalid_history');assert.equal(out.selected.reported,null);assert.doesNotMatch(JSON.stringify(out),/PRIVATE_SENTINEL/);}
});
