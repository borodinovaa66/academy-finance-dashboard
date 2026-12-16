'use strict';
const fs=require('node:fs'),path=require('node:path');
const finite=v=>typeof v==='number'&&Number.isFinite(v),round=v=>Math.round(v*100)/100;
function readAccrualCheck(dir,month){
 const file=path.join(dir,'pnl-accrual-check.json');if(!fs.existsSync(file))return null;
 const invalid=()=>({available:false,warning:'Сверка начислений 1С не прошла проверку итогов.'});
 if(fs.lstatSync(file).isSymbolicLink()||fs.statSync(file).size>256*1024)return invalid();
 let d;try{d=JSON.parse(fs.readFileSync(file,'utf8'));}catch{return invalid();}
 if(!d||Array.isArray(d)||d.schemaVersion!==1||typeof d.asOf!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(d.asOf)||!Array.isArray(d.months)||d.months.length>120)return invalid();
 const required=['overhead','production','otherExpense','directCorrection','postedExpense','bookRevenueGross','bookVat','bookOtherIncome'];
 const optional=['payrollGross','employerContributions','usnPosting'];const seen=new Set(),rows=[];
 for(const m of d.months){
  if(!m||typeof m.month!=='string'||!/^2026-(0[1-9]|1[01])$/.test(m.month)||seen.has(m.month)||!['posted_only','partial'].includes(m.coverage)||required.some(k=>!finite(m[k]))||optional.some(k=>m[k]!==null&&!finite(m[k])))return invalid();
  if(['overhead','production','otherExpense','postedExpense','bookRevenueGross','bookVat'].some(k=>m[k]<0)||Math.abs(round(m.overhead+m.production+m.otherExpense+m.directCorrection)-round(m.postedExpense))>.011)return invalid();
  if(optional.some(k=>finite(m[k])&&m[k]<0)||m.coverage==='partial'&&(m.payrollGross!==null||m.employerContributions!==null)||finite(m.payrollGross)&&finite(m.employerContributions)&&m.payrollGross+m.employerContributions>m.overhead+.011)return invalid();
  seen.add(m.month);rows.push({month:m.month,url:'/cabinet/pnl/'+m.month,coverage:m.coverage,...Object.fromEntries([...required,...optional].map(k=>[k,m[k]===null?null:round(m[k])]))});
 }
 let sourceUrl=null;try{const u=new URL(d.source?.url);if(u.protocol==='https:'&&!u.username&&!u.password)sourceUrl=u.href;}catch{}
 return {available:true,asOf:d.asOf,source:{title:String(d.source?.title||'1С БП').slice(0,300),url:sourceUrl},notes:(Array.isArray(d.notes)?d.notes:[]).map(x=>String(x).slice(0,2500)),months:rows.sort((a,b)=>a.month.localeCompare(b.month)),selected:rows.find(m=>m.month===month)||null};
}
module.exports={readAccrualCheck};
