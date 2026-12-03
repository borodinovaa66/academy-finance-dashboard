const fs=require('node:fs');
const path=require('node:path');
const {readCashPlan}=require('./cash-plan');
const {readSupplement,combineBankReports,readLiveReceivables}=require('./daily-sources');
const {planFact}=require('./plan-fact');
const fields=['externalIncome','interest','externalExpense','refunds'];
const cents=v=>Math.round(Number(v||0)*100);
const rub=v=>v/100;
function validateMonth(value){
  if(typeof value!=='string'||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(value))throw Object.assign(new Error('Некорректный месяц'),{statusCode:400});
  return value;
}
function manualReport(entries,month,today){
  validateMonth(month);
  const rows=entries.filter(r=>r.report_date?.startsWith(month+'-')&&r.status==='confirmed'&&!/стартовые данные из примера/i.test(r.comment||'')).sort((a,b)=>a.report_date.localeCompare(b.report_date));
  const totals=Object.fromEntries(fields.map(k=>[k,0]));
  const result=rows.map(r=>{
    const row={date:r.report_date,externalIncome:cents(r.client_income),interest:cents(r.deposit_income),externalExpense:cents(r.expense),refunds:cents(r.client_refunds)};
    for(const k of fields)totals[k]+=row[k];
    const out={...row};for(const k of fields)out[k]=rub(row[k]);
    return {...out,netFlow:rub(row.externalIncome+row.interest-row.externalExpense),cashBalance:r.cash_balance==null?null:Number(r.cash_balance),confirmed:true,
      cumulative:{...Object.fromEntries(fields.map(k=>[k,rub(totals[k])])),netFlow:rub(totals.externalIncome+totals.interest-totals.externalExpense)}};
  });
  const last=result.at(-1)||null;
  const missingDays=[];
  if(last){const end=Number(last.date.slice(-2)),present=new Set(result.map(r=>r.date));for(let d=1;d<=end;d++){const day=month+'-'+String(d).padStart(2,'0');if(!present.has(day))missingDays.push(day);}}
  return {month,source:'accountant',scope:'Ввод бухгалтерии · исходный периметр не подтверждён выписками',throughDate:last?.date||null,
    totals:last?{...last.cumulative,cashBalance:last.cashBalance}:null,rows:result,missingDays,complete:false,
    classification:'Исторический ручной ввод. Возвраты входят в списания и повторно не вычитаются. Пропущенные дни не заполнены нулями.',today};
}
function readDailyReport(db,month,source,privateDir){
  validateMonth(month);
  let budget=null,budgetWarning=null;
  try{budget=readCashPlan(privateDir,month);}catch{budgetWarning='Бюджет не прошёл проверку. Банковские факты сохранены; план временно недоступен.';}
  if(source==='accountant'){
    const entries=db.prepare('SELECT report_date,client_income,deposit_income,expense,client_refunds,cash_balance,status,comment FROM daily_entries WHERE substr(report_date,1,7)=? ORDER BY report_date').all(month);
    const latest=db.prepare("SELECT MAX(report_date) date FROM daily_entries WHERE status='confirmed' AND comment NOT LIKE '%Стартовые данные из примера%'").get();
    const result={...manualReport(entries,month,new Date().toISOString().slice(0,10)),latestAvailableDate:latest?.date||null,budget,budgetWarning};
    return {...result,planFact:planFact(result,budget)};
  }
  if(!['bank','tbank','vtb'].includes(source))throw Object.assign(new Error('Неизвестный источник'),{statusCode:400});
  let supplement=null,sourceWarning=null;
  try{supplement=readSupplement(privateDir);}catch{sourceWarning='Дополнительные источники не прошли проверку. Подтверждённые данные Т-Банка сохранены.';}
  const file=path.join(privateDir,'bank-daily.json');
  const snapshot=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{months:{}};
  const tbank=snapshot.months?.[month],vtb=supplement?.vtb?.months?.[month];
  const availableMonths=[...new Set([...Object.keys(snapshot.months||{}),...Object.keys(supplement?.vtb?.months||{})])].sort();
  let report=source==='vtb'?vtb:source==='tbank'?tbank:(tbank&&vtb?combineBankReports(tbank,vtb,month):tbank||vtb);
  const bank=report===vtb?'vtb':'tbank';
  if(report&&!report.bankScope)report={...report,bankScope:bank,sourceCoverage:[{bank,throughDate:report.throughDate,asOf:report.asOf||snapshot.updatedAt,complete:report.complete}]};
  if(report?.missingDays?.length)sourceWarning='В источниках есть пропуски дней: общий итог включает только совместно подтверждённые дни, это не полный итог периода.';
  if(!sourceWarning&&report?.sourceCoverage?.some(r=>r.throughDate!==report.throughDate))sourceWarning='Общий итог ограничен общей датой банков. Более свежие данные доступны в отдельных источниках.';
  let evidence=month==='2026-11'&&supplement?{updatedAt:supplement.updatedAt,receivables:supplement.receivables,onec:supplement.onec,status:supplement.status}:null;
  let live=null;try{live=readLiveReceivables(privateDir);}catch{live={sync:{state:'error',errorCode:'LIVE_SNAPSHOT_INVALID'}};}
  if(live){
    evidence=evidence||{updatedAt:live.sync.checkedAt||null,receivables:null,onec:null,status:{}};
    if(live.receivables)evidence.receivables=live.receivables;
    evidence.receivablesSync=live.sync;evidence.receivablesPeriod='current_stock';
    const stale=!live.sync.lastSuccessAt||Date.now()-Date.parse(live.sync.lastSuccessAt)>15*60*1000;
    evidence.status={...evidence.status,
      tbank:tbank?'Автоматический банковский снимок по '+tbank.throughDate:'За выбранный месяц снимка Т-Банка нет',
      vtb:vtb?'Ручная проверенная выписка по '+vtb.throughDate:'За выбранный месяц снимка ВТБ нет',
      receivables:live.sync.state==='ok'&&!stale?'Серверное чтение каждые 5 минут; последняя проверка '+live.sync.lastSuccessAt:'Ошибка или задержка серверного чтения; сохранён последний корректный снимок',
      onec:'Серверный вход не подтверждён: HTTP 401. Нужна сквозная авторизация учётной записи облака и пользователя базы.'};
  }

  const result={...(report||{source:'bank',rows:[],totals:null,complete:false,scope:'За выбранный месяц банковского снимка нет'}),month,updatedAt:snapshot.updatedAt,availableMonths,fullCompanyCoverage:false,budget,budgetWarning,sourceWarning,evidence};
  return {...result,planFact:planFact(result,budget)};
}
module.exports={manualReport,validateMonth,readDailyReport};
