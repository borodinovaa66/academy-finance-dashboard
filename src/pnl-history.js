'use strict';
// Historical reports retain their own accounting basis. Never attach their costs
// to revenue from a different product register, or infer personal payouts.
const fs=require('node:fs'),path=require('node:path');
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const round=v=>Math.round((v+Number.EPSILON)*100)/100;
const money=v=>finite(v)?round(v):null;
const text=v=>String(v||'').slice(0,2500);
const date=v=>/^20\d{2}-\d{2}-\d{2}$/.test(v||'')?v:null;
const url=v=>{try{const u=new URL(v);return u.protocol==='https:'?u.href:null;}catch{return null;}};
const source=v=>({title:text(v?.title||'Исторический источник'),url:url(v?.url)});
const same=(a,b)=>Math.abs(a-b)<.021; // Independent source cells are rounded to kopecks.
function readHistory(dir){
 const file=path.join(dir,'pnl-history.json');if(!fs.existsSync(file))return {};
 if(fs.lstatSync(file).isSymbolicLink()||fs.statSync(file).size>4*1024*1024)throw Error('Invalid historical P&L file');
 const data=JSON.parse(fs.readFileSync(file,'utf8'));
 if(data.schemaVersion!==1||!data.months||Array.isArray(data.months))throw Error('Invalid historical P&L schema');
 return data.months;
}
function reported(v){
 if(!v||!date(v.asOf)||typeof v.kind!=='string'||!['dividend_proxy','onec_report'].includes(v.kind)||typeof v.methodKey!=='string'||{dividend_proxy:'olga_hybrid',onec_report:'onec_main'}[v.kind]!==v.methodKey)return null;
 if(!['income','operatingExpense','taxes','totalExpense','result'].every(k=>finite(v[k])))return null;
 if(v.operatingExpense<0||v.taxes<0||!Array.isArray(v.expenseRows)||!v.expenseRows.length||v.expenseRows.some(x=>!x.name||!finite(x.amount)||x.amount<0))return null;
 if(!same(v.expenseRows.reduce((s,x)=>s+x.amount,0),v.operatingExpense)||!same(v.operatingExpense+v.taxes,v.totalExpense)||!same(v.income-v.totalExpense,v.result))return null;
 const out={kind:v.kind,methodKey:v.methodKey,asOf:v.asOf,source:source(v.source),notes:(v.notes||[]).map(text),evidence:url(v.evidence),expenseRows:v.expenseRows.map(x=>({name:text(x.name),amount:money(x.amount)})),margin:v.income>0?round(v.result/v.income*100):null};
 for(const k of ['income','operatingExpense','taxes','totalExpense','result'])out[k]=money(v[k]);
 out.sourceFile=text(v.sourceFile);out.sourceSha256=/^[a-f0-9]{64}$/.test(v.sourceSha256||'')?v.sourceSha256:null;
 out.sourceCells=Object.fromEntries(Object.entries(v.sourceCells||{}).filter(([k,val])=>['income','taxes','result'].includes(k)&&/^[A-Z]{1,3}\d{1,6}$/.test(val)));
 return out;
}
function dividends(v){
 if(!v||!date(v.asOf))return null;
 const keys=['income','expense','taxes','result'];
 const complete=keys.every(k=>finite(v[k]));
 if(complete&&!same(v.income-v.expense-v.taxes,v.result))return null;
 // A future placeholder tax row is not a calculated loss.
 if(!complete&&keys.some(k=>finite(v[k])))return null;
 const out={asOf:v.asOf,source:source(v.source),method:text(v.method),methodEvidence:url(v.methodEvidence),paymentWarning:text(v.paymentWarning),paidRecorded:money(v.paidRecorded),paidVerified:false,remainingPayable:null};
 for(const k of keys)out[k]=money(v[k]);
 if(v.early&&finite(v.early.income)&&finite(v.early.result))out.early={income:money(v.early.income),result:money(v.early.result),source:source(v.early.source),warning:text(v.early.warning)};
 out.events=(Array.isArray(v.events)?v.events:[]).filter(e=>e.kind==='business_to_business'&&date(e.date)&&finite(e.amount)&&e.amount>0).map(e=>({date:e.date,amount:money(e.amount),kind:e.kind,source:text(e.source),url:url(e.url),note:text(e.note)}));
 return out;
}
function attachHistory(period,entry){
 period.reported=null;period.dividends=dividends(entry?.dividends);
 if(!entry?.primary)return period;
 // An explicit modern model has priority over historical fallback.
 if(['preliminary','closed','invalid_model','stale_model'].includes(period.status))return period;
 const r=reported(entry.primary);
 if(!r){period.status='invalid_history';period.warning='Исторический расчёт не прошёл арифметическую сверку. Его итог временно не показан.';return period;}
 period.reported=r;period.status=r.kind==='onec_report'?'source_report':'historical_proxy';period.asOf=r.asOf;period.source=r.source;period.assumptions=r.notes;
 return period;
}
module.exports={readHistory,attachHistory};
