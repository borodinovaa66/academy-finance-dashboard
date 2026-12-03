const fs=require('node:fs'),path=require('node:path');
const {generationFile}=require('./budget-generation');
const {readMonthlyFile}=require('./monthly-data');

// Budget targets and bank facts have different coverage. Keep that distinction
// even when a month has a complete statement for the approved bank accounts.
function readCashPlan(privateDir,month){
  const selected=readMonthlyFile(privateDir,'monthly-budgets.json').months[month];
  if(selected){
    const {validateBudgetSnapshot}=require('./budget');validateBudgetSnapshot({schemaVersion:1,months:{[month]:selected}});
    const target=selected.cashTarget,blocks=selected.expenseBlocks;
    if(target?.kind!=='cash_receipts_target'||target.total!==selected.income.amount||!Array.isArray(target.rows)||!Array.isArray(blocks))throw Error('Invalid monthly cash target');
    const total=rows=>rows.reduce((sum,row)=>{if(typeof row.amount!=='number'||!Number.isFinite(row.amount)||row.amount<0)throw Error('Invalid monthly plan row');return sum+Math.round(row.amount*100);},0);
    if((target.total!==null&&total(target.rows)!==Math.round(target.total*100))||total(blocks)!==Math.round(selected.expense.amount*100))throw Error('Monthly cash target does not reconcile');
    return {month,asOf:selected.asOf,version:selected.version,sourceUrl:selected.sourceUrl,comparable:false,executionPercent:null,
      income:{kind:'cash_receipts_target',total:selected.cashTarget.total,rows:selected.cashTarget.rows,newSales:null,receivables:null,dailySchedule:null,revenuePlan:null},
      expense:{total:selected.expense.amount,blocks:selected.expenseBlocks,note:'План затрат из бюджетных форм; банковские списания имеют другой состав и период признания.'},
      sources:selected.sources,notes:selected.notes};
  }
  const file=generationFile(privateDir,'cash-plan.json');
  if(!fs.existsSync(file))return null;
  const data=JSON.parse(fs.readFileSync(file,'utf8'));
  if(data.schemaVersion!==1)throw new Error('Unsupported cash plan schema');
  const p=data.months?.[month];if(!p)return null;
  const cents=n=>{if(typeof n!=='number'||!Number.isFinite(n)||n<0)throw new Error('Invalid budget amount');return Math.round(n*100);};
  const sum=rows=>rows.reduce((s,r)=>s+cents(r.amount),0);
  if(p.income.kind!=='cash_receipts_target'||p.income.rows.some(r=>!['new_sales','receivables'].includes(r.kind))||sum(p.income.rows)!==cents(p.income.total)||sum(p.expense.blocks)!==cents(p.expense.total))throw new Error('Budget does not reconcile');
  return {...p,month,comparable:false,executionPercent:null,
    income:{...p.income,newSales:sum(p.income.rows.filter(r=>r.kind==='new_sales'))/100,receivables:sum(p.income.rows.filter(r=>r.kind==='receivables'))/100,dailySchedule:null,revenuePlan:null}};
}
module.exports={readCashPlan};
