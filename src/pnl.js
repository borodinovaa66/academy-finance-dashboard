'use strict';
const fs=require('node:fs'),path=require('node:path');
const {readMonthlyFile}=require('./monthly-data');
const {validateMonth}=require('./daily');
const {readHistory,attachHistory}=require('./pnl-history');
const {readAccrualCheck}=require('./pnl-accrual-check');
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const round=v=>Math.round((v+Number.EPSILON)*100)/100;
const money=v=>finite(v)?round(v):null;
const sourceUrl=value=>{try{const u=new URL(value);return u.protocol==='https:'?u.href:null;}catch{return null;}};
function source(value){return {title:String(value?.title||'Рабочий реестр'),url:sourceUrl(value?.url)};}
function shiftMonth(month,delta){const d=new Date(month+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+delta);return d.toISOString().slice(0,7);}
function compare(value,baseline){if(!finite(value)||!finite(baseline))return null;return {delta:round(value-baseline),percent:baseline>0?round((value-baseline)/baseline*100):null};}
function readModels(dir){
 const file=path.join(dir,'pnl-months.json');if(!fs.existsSync(file))return {months:{}};
 if(fs.lstatSync(file).isSymbolicLink()||fs.statSync(file).size>4*1024*1024)throw Error('Invalid P&L source');
 const data=JSON.parse(fs.readFileSync(file,'utf8'));if(data.schemaVersion!==1||!data.months||Array.isArray(data.months))throw Error('Invalid P&L schema');return data;
}
function validModel(m){
 if(!m||!['preliminary','closed'].includes(m.status)||!/^20\d{2}-\d{2}-\d{2}$/.test(m.asOf||''))return false;
 if(!['revenueGross','vat','revenueNet','operatingExpense','operatingProfit','otherIncome','taxBase','taxReduced','netProfitBase','netProfitReduced'].every(k=>finite(m[k])))return false;
 if(!Array.isArray(m.expenses)||!m.expenses.length||m.expenses.some(e=>!e.name||!finite(e.amount)||e.amount<0))return false;
 const same=(a,b)=>Math.abs(round(a)-round(b))<.011;
 return same(m.revenueGross-m.vat,m.revenueNet)&&same(m.expenses.reduce((s,x)=>s+x.amount,0),m.operatingExpense)&&same(m.revenueNet-m.operatingExpense,m.operatingProfit)&&same(m.operatingProfit+m.otherIncome-m.taxBase,m.netProfitBase)&&same(m.operatingProfit+m.otherIncome-m.taxReduced,m.netProfitReduced)&&m.taxBase>=0&&m.taxReduced>=0&&m.taxReduced<=m.taxBase&&(m.status!=='closed'||finite(m.closedNetProfit)&&same(m.closedNetProfit,m.netProfitBase));
}
function period(month,revenues,models){
 const r=revenues[month]||null,m=models[month]||null;
 const metrics={revenueGross:money(r?.amount),vat:null,revenueNet:null,operatingExpense:null,operatingProfit:null,otherIncome:null,taxBase:null,taxReduced:null,netProfitBase:null,netProfitReduced:null,marginBase:null,marginReduced:null};
 const result={month,url:'/cabinet/pnl/'+month,status:finite(r?.amount)?'revenue_only':'missing',asOf:r?.asOf||null,metrics,planRevenueGross:money(r?.plan),closedNetProfit:null,expenses:[],assumptions:[],source:source(r?.source),revenueSource:source(r?.source),revenueAsOf:r?.asOf||null,warning:null};
 if(!m)return result;
 if(!validModel(m)){result.status='invalid_model';result.warning='Рабочая модель не прошла сверку итогов. Прибыль и начисленные расходы временно не показаны.';return result;}
 if(!finite(r?.amount)||Math.abs(round(m.revenueGross)-round(r.amount))>.011){result.status='stale_model';result.warning='Выручка обновилась после расчёта ОПиУ. Для новой версии ещё не сверены расходы и прибыль.';return result;}
 result.status=m.status;result.asOf=m.asOf;result.source=source(m.source);result.assumptions=Array.isArray(m.assumptions)?m.assumptions.map(String):[];result.comparisonGroup=String(m.comparisonGroup||'accrual_working').slice(0,100);
 for(const key of Object.keys(metrics))if(key in m)metrics[key]=money(m[key]);
 metrics.marginBase=m.revenueNet>0?round(m.netProfitBase/m.revenueNet*100):null;metrics.marginReduced=m.revenueNet>0?round(m.netProfitReduced/m.revenueNet*100):null;
 result.closedNetProfit=m.status==='closed'?money(m.closedNetProfit):null;
 result.expenses=m.expenses.map(e=>({name:String(e.name),amount:money(e.amount)}));return result;
}
function comparisons(selected,other){const conflict=selected.comparisonGroup&&other?.comparisonGroup&&selected.comparisonGroup!==other.comparisonGroup;return Object.fromEntries(Object.keys(selected.metrics).map(k=>[k,conflict?null:compare(selected.metrics[k],other?.metrics[k])]));}
function pnlReport(dir,month,currentMonth=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit'}).format(new Date())){
 validateMonth(month);if(month<'2026-01'||month>currentMonth)throw Object.assign(Error('Период вне доступного диапазона'),{statusCode:400});
 const revenues=readMonthlyFile(dir,'monthly-revenue.json').months,models=readModels(dir).months,history=readHistory(dir);
 const get=m=>attachHistory(period(m,revenues,models),history[m]);
 const selected=get(month),prior=get(shiftMonth(month,-1)),yearAgo=get(shiftMonth(month,-12));
 const historicalCompare=other=>Object.fromEntries(['income','operatingExpense','totalExpense','result','margin'].map(k=>[k,selected.reported&&other.reported&&selected.reported.methodKey===other.reported.methodKey?compare(selected.reported[k],other.reported[k]):null]));
 const basisKey=s=>s.reported?.methodKey||(['preliminary','closed'].includes(s.status)?s.comparisonGroup:null);
 const months=[];for(let m='2026-01';m<=currentMonth;m=shiftMonth(m,1))months.push(get(m));
 return {month,selected,accrualCheck:readAccrualCheck(dir,month),previous:month>'2026-01'?{month:prior.month,url:prior.url}:null,next:month<currentMonth?{month:shiftMonth(month,1),url:'/cabinet/pnl/'+shiftMonth(month,1)}:null,
  history:months.filter(x=>x.month.slice(0,4)===month.slice(0,4)),availableMonths:months.map(x=>({month:x.month,url:x.url,status:x.status})),
  comparisons:{previous:comparisons(selected,prior),yearAgo:comparisons(selected,yearAgo),plan:{revenueGross:compare(selected.metrics.revenueGross,selected.planRevenueGross)},reported:{previous:historicalCompare(prior),yearAgo:historicalCompare(yearAgo)}},
  comparisonWarnings:{previous:basisKey(selected)&&basisKey(prior)&&basisKey(selected)!==basisKey(prior)?'Методика или версия межмесячной сверки изменилась. Темп роста прибыли не рассчитан; годовой итог не подтверждён.':null},
  comparisonPeriods:{previous:prior.month,yearAgo:yearAgo.month},
  basis:{revenue:'Выручка признаётся по оказанным услугам. Динамика выручки — с НДС; прибыль и рентабельность — на базе выручки без НДС.',profit:'Предварительный расчёт не означает закрытия месяца. Банковские списания и планы бюджета не заменяют начисленные расходы.',tax:'Основной вариант — УСН без уменьшения. Второй вариант — условное уменьшение на 50% из рабочей модели; это не подтверждённый вычет.'}};
}
module.exports={pnlReport,compare,shiftMonth};
