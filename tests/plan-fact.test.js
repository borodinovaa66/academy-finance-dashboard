const test=require('node:test'),assert=require('node:assert/strict');
test('bank actuals and budget targets yield a scoped comparison through the actual cutoff',()=>{
 const {planFact}=require('../src/plan-fact');
 const p=planFact({month:'2026-12',throughDate:'2026-12-02',complete:true,fullCompanyCoverage:false,totals:{externalIncome:200,interest:5,externalExpense:40,netFlow:165}}, {income:{total:1000},expense:{total:600}});
 assert.equal(p.income.actual,200);assert.equal(p.income.plan,1000);assert.equal(p.income.percent,20);assert.equal(p.net.actual,165);assert.equal(p.net.plan,400);assert.equal(p.income.forecast,3100);assert.equal(p.companyCoverage,false);assert.equal(p.elapsedDays,2);
});
test('missing targets and missing bank facts stay unknown, negative flow is preserved',()=>{
 const {planFact}=require('../src/plan-fact');
 const p=planFact({month:'2026-02',throughDate:'2026-02-28',complete:true,totals:{externalIncome:0,externalExpense:100,netFlow:-100}},null);
 assert.equal(p.income.plan,null);assert.equal(p.income.percent,null);assert.equal(p.net.actual,-100);assert.equal(p.net.forecast,-100);
 const empty=planFact({month:'2026-01',rows:[],totals:null},null);assert.equal(empty.net.actual,null);assert.equal(empty.income.forecast,null);
});
test('incomplete daily coverage does not create a pace forecast or divide by zero',()=>{
 const {planFact}=require('../src/plan-fact');
 const p=planFact({month:'2026-03',throughDate:'2026-03-10',complete:false,totals:{externalIncome:30,externalExpense:5,netFlow:25}}, {income:{total:0},expense:{total:10}});
 assert.equal(p.income.percent,null);assert.equal(p.income.forecast,null);assert.equal(p.net.plan,-10);
});
