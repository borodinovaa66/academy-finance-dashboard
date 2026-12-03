const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {createHash} = require('node:crypto');
const {readBudget} = require('../src/budget');

test('expense decisions use the exact source version and cannot expose individual payroll', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'finance-review-test-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const expense = {id:'expense', name:'Expense', amount:22, children:[
    {id:'payroll', name:'Payroll', amount:20, personalDetail:true, breakdown:[20,0,0,0],
      children:[{id:'r2',row:2,name:'Hidden person',amount:20}]},
    {id:'r3', row:3, name:'Public line', amount:2}
  ]};
  const monthly = {schemaVersion:1, months:{'2026-12':{income:{id:'inc',name:'Income',amount:0},expense}}};
  const save = () => fs.writeFileSync(path.join(dir,'monthly-budgets.json'),JSON.stringify(monthly));
  save();
  const file = path.join(dir,'expense-review-2026-12.json');
  fs.writeFileSync(file, JSON.stringify({
    schemaVersion:1,month:'2026-12',asOf:'2026-12-03',totalRows:2,confirmed:0,
    budgetHash:createHash('sha256').update(JSON.stringify(expense)).digest('hex'),
    rows:{r2:{check:'Private payroll evidence',automation:{process:'pilot',task:'Private employee work'}},
      r3:{check:'Public decision evidence',automation:{process:'pilot',task:'Shared service work'}}},
    automationPlan:{groups:[{id:'pilot',rank:1,title:'Pilot',refs:['r2','r3'],payrollSubtotal:20}],
      scope:{total:22,count:2,totals:{payroll:20,services:2},counts:{payroll:1,services:1}}, first:{id:'pilot',title:'Pilot',why:'Review',payrollPilot:'pilot'},sources:{}},
    cases:[{id:'pilot',refs:['r2'],base:20},{id:'private',refs:['r2'],base:20,ownerOnly:true},{id:'service',refs:['r3'],base:2}]
  }));
  const owner=readBudget(dir,'2026-12','owner').review;
  assert.equal(owner.state,'ready');
  assert.equal(owner.cases.length,3);
  assert.match(JSON.stringify(owner),/Private payroll evidence/);
  assert.equal(owner.rows.r2.automation.task,'Private employee work');
  for (const role of ['accountant','viewer']) {
    const shared=readBudget(dir,'2026-12',role).review;
    assert.deepEqual(Object.keys(shared.rows),['r3']);
    assert.deepEqual(shared.cases[0],{id:'pilot',refs:[],base:null});
    assert.equal(shared.automationPlan.groups[0].id,'pilot');
    assert.equal(shared.rows.r3.automation.task,'Shared service work');
    assert.doesNotMatch(JSON.stringify(shared),/Private payroll evidence|Private employee work|payrollSubtotal|"r2"|"private"/);
  }
  assert.equal(readBudget(dir,'2026-11','owner'),null);
  // Keep the totals unchanged and change a single covered line's purpose.
  expense.children[1].name='Different service';save();
  const stale=readBudget(dir,'2026-12','owner');
  assert.equal(stale.expense.amount,22);
  assert.deepEqual(stale.review,{state:'outdated',asOf:'2026-12-03'});
});
