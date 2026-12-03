'use strict';
const round=n=>Math.round((n+Number.EPSILON)*100)/100;
function planFact(report,budget){
 const match=/^(\d{4})-(\d{2})$/.exec(report.month),days=new Date(Date.UTC(+match[1],+match[2],0)).getUTCDate();
 const elapsed=report.throughDate?.startsWith(report.month+'-')?Number(report.throughDate.slice(8)):0;
 const total=report.totals,known=n=>typeof n==='number'&&Number.isFinite(n)?n:null;
 const income=known(budget?.income?.total),expense=known(budget?.expense?.total);
 function metric(actual,plan){return {actual:known(actual),plan,percent:plan>0&&known(actual)!==null?round(actual/plan*100):null,
   delta:known(actual)!==null&&plan!==null?round(actual-plan):null,
   forecast:known(actual)!==null&&elapsed>0&&report.complete===true?round(actual/elapsed*days):null};}
 return {income:metric(total?.externalIncome,income),expense:metric(total?.externalExpense,expense),net:metric(total?.netFlow,income!==null&&expense!==null?round(income-expense):null),
  elapsedDays:elapsed,daysInMonth:days,companyCoverage:report.fullCompanyCoverage===true,
  note:'Факт относится к учтённым счетам; план — к компании. Прогноз по среднему темпу относится только к этим счетам и не заменяет календарь поступлений.'};
}
module.exports={planFact};
