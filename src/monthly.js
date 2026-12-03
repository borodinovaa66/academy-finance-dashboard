'use strict';
const {readMonthlyFile}=require('./monthly-data');
const {readDailyReport,validateMonth}=require('./daily');
function monthlyReport(db,dir,month){
 validateMonth(month);const daily=readDailyReport(db,month,'bank',dir),revenue=readMonthlyFile(dir,'monthly-revenue.json').months[month]||null;
 return {month,revenue,bank:{totals:daily.totals,throughDate:daily.throughDate,scope:daily.scope,complete:daily.complete,accounts:daily.accounts||[],sourceWarning:daily.sourceWarning,sourceCoverage:daily.sourceCoverage||[],fullCompanyCoverage:false},budget:daily.budget,
   operatingProfit:null,netProfit:null,note:'Банковские списания не заменяют расходы по периодам. Закрытая чистая прибыль за выбранный месяц не подтверждена.'};
}
module.exports={monthlyReport};
