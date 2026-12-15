(() => {
 'use strict';
 const root=document.getElementById('finance-pnl-report');if(!root)return;
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const known=v=>typeof v==='number'&&Number.isFinite(v);
 const number=(v,d=0)=>known(v)?v.toLocaleString('ru-RU',{maximumFractionDigits:d}):'—';
 const money=(v,d=0)=>known(v)?number(v,d)+' ₽':'Не рассчитано';
 const pct=v=>known(v)?number(v,1)+'%':'—';
 const short=v=>known(v)?number(v/1000000,2)+' млн':'—';
 const label=(m,style='long')=>new Intl.DateTimeFormat('ru-RU',{month:style,year:style==='long'?'numeric':undefined,timeZone:'UTC'}).format(new Date(m+'-01T00:00:00Z'));
 const date=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')?v.split('-').reverse().join('.'):v||'нет версии';
 let data=null,reduced=false,generation=0,lastMonth='';
 const profitKey=()=>reduced?'netProfitReduced':'netProfitBase',marginKey=()=>reduced?'marginReduced':'marginBase',taxKey=()=>reduced?'taxReduced':'taxBase';
 function delta(c,unit='₽'){
  if(!c)return '<span class="pnl-muted">Нет сопоставимых данных</span>';
  const sign=c.delta>0?'+':'',absolute=unit==='п. п.'?sign+number(c.delta,1)+' п. п.':sign+money(c.delta);
  return `<span>${known(c.percent)&&unit!=='п. п.'?(c.percent>0?'+':'')+pct(c.percent)+' · ':''}${absolute}</span>`;
 }
 function card(title,value,kind,note,comparison){return `<article class="pnl-kpi ${kind||''}"><h2>${esc(title)}</h2><strong title="${esc(kind==='margin'?pct(value):money(value,2))}">${kind==='margin'?pct(value):money(value)}</strong><p>${esc(note)}</p><div class="pnl-kpi-change">${delta(comparison,kind==='margin'?'п. п.':'₽')} <small>к предыдущему месяцу</small></div></article>`;}
 function chart(rows,key,title,highlight,color='#487b9b'){
  const values=rows.map(x=>x.metrics[key]).filter(known);
  if(!values.length)return '<div class="pnl-empty">Пока нет сопоставимых расчётов для этого графика.</div>';
  const w=760,h=220,left=52,top=17,bottom=174,right=12,min=Math.min(0,...values),max=Math.max(1,...values),span=max-min;
  const y=v=>bottom-(v-min)/span*(bottom-top),step=(w-left-right)/rows.length;
  let svg=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title>`;
  for(const f of [0,.5,1]){const v=min+f*span;svg+=`<line x1="${left}" x2="${w-right}" y1="${y(v)}" y2="${y(v)}" class="pnl-grid"/><text x="${left-8}" y="${y(v)+4}" text-anchor="end" class="pnl-axis">${number(v/1000000,1)}</text>`;}
  rows.forEach((r,i)=>{const v=r.metrics[key],x=left+i*step+step*.2,bw=step*.6,isSelected=r.month===highlight,fill=v<0?'#bd5256':isSelected?'#244f6e':color;
   svg+=`<a href="${r.url}" aria-label="${esc(label(r.month)+': '+money(v,2))}"><title>${esc(label(r.month)+': '+money(v,2))}</title>`;
   if(known(v))svg+=`<rect x="${x}" y="${Math.min(y(0),y(v))}" width="${bw}" height="${Math.max(Math.abs(y(v)-y(0)),1)}" rx="3" fill="${fill}"/>`;
   else svg+=`<text x="${x+bw/2}" y="${y(0)-5}" text-anchor="middle" class="pnl-axis">—</text>`;
   svg+=`<text x="${x+bw/2}" y="195" text-anchor="middle" class="pnl-axis${isSelected?' pnl-axis-selected':''}">${esc(label(r.month,'short').replace('.',''))}</text></a>`;
  });return svg+'</svg>';
 }
 function bridge(m){
  if(!known(m.revenueNet)||!known(m[profitKey()]))return '<div class="pnl-empty">Для расчёта прибыли нужны начисленные расходы и налоги за месяц.</div>';
  const items=[['Выручка без НДС',m.revenueNet,'total'],['Расходы',-m.operatingExpense],['Прочий доход',m.otherIncome],['УСН',-m[taxKey()]],['Чистая прибыль',m[profitKey()],'total']];
  let cursor=0;const points=items.map(([name,value,type])=>{const from=type==='total'?0:cursor,to=type==='total'?value:cursor+value;cursor=to;return {name,value,from,to,type};});
  const max=Math.max(...points.flatMap(p=>[p.from,p.to]),1),min=Math.min(0,...points.flatMap(p=>[p.from,p.to])),y=v=>185-(v-min)/(max-min)*140;
  return '<svg viewBox="0 0 760 240" role="img" aria-label="Переход от выручки без НДС к расчётной чистой прибыли"><title>Выручка минус расходы плюс прочие доходы минус УСН</title>'+points.map((p,i)=>{
   const x=35+i*148,fill=p.type==='total'?(i===4?'#3e7b69':'#315f84'):p.value<0?'#91a2b1':'#7b9b8d';
   return `<g><title>${esc(p.name+': '+money(p.value,2))}</title><rect x="${x}" y="${Math.min(y(p.from),y(p.to))}" width="100" height="${Math.max(Math.abs(y(p.from)-y(p.to)),2)}" rx="3" fill="${fill}"/><text x="${x+50}" y="${Math.min(y(p.from),y(p.to))-9}" text-anchor="middle" class="pnl-bridge-value">${esc(short(p.value))}</text><text x="${x+50}" y="218" text-anchor="middle" class="pnl-axis">${esc(p.name)}</text></g>`;
  }).join('')+'</svg>';
 }
 function render(){
  if(!data)return;const d=data,s=d.selected,m=s.metrics;if(s.status==='closed')reduced=false;const baseProfit=profitKey(),margin=marginKey(),hasModel=known(m[baseProfit]),prev=d.comparisons.previous;
  const statuses={preliminary:'Предварительный расчёт',closed:'Месяц закрыт',revenue_only:'Выручка есть · расходы не сверены',missing:'Данных для расчёта пока нет',stale_model:'Нужна сверка новой версии',invalid_model:'Нужна проверка расчёта'};
  document.title='ОПиУ · '+label(d.month)+' · Финансовый кабинет';
  const months=d.availableMonths.filter(x=>x.month.slice(0,4)===d.month.slice(0,4));
  const previousLink=d.previous?`<a class="pnl-button" href="${d.previous.url}" aria-label="Предыдущий месяц">← ${esc(label(d.previous.month,'short'))}</a>`:'<span></span>';
  const nextLink=d.next?`<a class="pnl-button" href="${d.next.url}" aria-label="Следующий месяц">${esc(label(d.next.month,'short'))} →</a>`:'<span></span>';
  let html=`<header class="pnl-header"><div><p class="pnl-eyebrow">Академия · управленческая отчётность</p><h1>Прибыли и убытки</h1><p class="pnl-subtitle">${esc(label(d.month))} <span class="pnl-dot">·</span> ИП Медникова Е. Н.</p></div><div class="pnl-header-side"><span class="pnl-status${s.status==='closed'?' closed':''}">${esc(statuses[s.status])}</span><small>Версия данных: ${esc(date(s.asOf))}</small><button class="pnl-print" type="button" data-print>Печать / PDF</button></div></header>`;
  html+=`<nav class="pnl-months" aria-label="Страницы ОПиУ по месяцам">${months.map(x=>`<a href="${x.url}"${x.month===d.month?' aria-current="page"':''} title="${esc(label(x.month)+' · '+statuses[x.status])}">${esc(label(x.month,'short'))}<i class="pnl-month-dot ${['preliminary','closed'].includes(x.status)?'ready':x.status==='revenue_only'?'partial':''}" aria-hidden="true"></i></a>`).join('')}</nav>`;
  if(hasModel)html+=`<aside class="pnl-notice"><strong>${s.status==='closed'?'Подтверждённый расчёт':'Месяц ещё не закрыт.'}</strong> ${s.status==='closed'?'Версия отражена в источнике.':'Прибыль — рабочая оценка, которая изменится после сверки начислений, услуг и налогов. Допущения раскрыты внизу отчёта.'}</aside>`;
  else html+=`<aside class="pnl-notice">${esc(s.warning||'Полный ОПиУ за этот месяц ещё не собран. Доступная выручка показана отдельно; расходы и прибыль не заменяются банковскими списаниями или планом.')}</aside>`;
  html+=`<section class="pnl-kpis" aria-label="Основные показатели">${known(m.revenueNet)?card('Выручка без НДС',m.revenueNet,'','С НДС: '+money(m.revenueGross),prev.revenueNet):card('Признанная выручка с НДС',m.revenueGross,'',known(m.revenueGross)?'НДС отдельно ещё не сверён':'Фактические начисления не представлены',prev.revenueGross)}${card('Операционные расходы',m.operatingExpense,'','Начислено за выбранный месяц',prev.operatingExpense)}${card(s.status==='closed'?'Чистая прибыль':'Расчётная чистая прибыль',m[baseProfit],known(m[baseProfit])&&m[baseProfit]<0?'loss':'profit',reduced?'УСН с условным уменьшением на 50%':'УСН без уменьшения',prev[baseProfit])}${card('Чистая рентабельность',m[margin],'margin','Прибыль / выручка без НДС',prev[margin])}</section>`;
  if(!known(m.revenueNet)&&known(m.revenueGross))html+=`<p class="pnl-revenue-only">Признанная выручка с НДС: <strong>${money(m.revenueGross,2)}</strong>. НДС за этот месяц в расчёте не выделен.</p>`;
  html+=`<section class="pnl-comparisons" aria-label="Сравнения"><article><h2>Выручка к прошлому месяцу</h2>${delta(prev.revenueGross)}<p>С НДС · ${esc(label(d.comparisonPeriods.previous))}</p></article><article><h2>План-факт выручки</h2>${delta(d.comparisons.plan.revenueGross)}<p>План по оказанным услугам: ${known(s.planRevenueGross)?money(s.planRevenueGross):'не представлен'}</p></article><article><h2>К тому же месяцу прошлого года</h2>${delta(d.comparisons.yearAgo.revenueGross)}<p>${d.comparisons.yearAgo.revenueGross?'Выручка с НДС':'Нет данных за '+esc(label(d.comparisonPeriods.yearAgo))+' Сравнение не рассчитано.'}</p></article></section>`;
  html+=`<div class="pnl-section-heading"><div><h2>Как меняется результат</h2><p>Выбери столбец или месяц, чтобы открыть его отчёт.</p></div><label class="pnl-scenario">Налоговый вариант<select id="pnl-tax-scenario"><option value="base"${!reduced?' selected':''}>УСН без уменьшения</option><option value="reduced"${reduced?' selected':''}>УСН с уменьшением 50% · условно</option></select></label></div>`;
  html+=`<section class="pnl-charts"><article class="pnl-panel"><div class="pnl-panel-title"><h3>Признанная выручка</h3><span>С НДС · млн ₽</span></div>${chart(d.history,'revenueGross','Выручка по месяцам с НДС',d.month)}<p class="pnl-caption">Рабочий реестр оказанных услуг. Суммы разных месяцев имеют собственные даты сверки.</p></article><article class="pnl-panel"><div class="pnl-panel-title"><h3>Чистая прибыль</h3><span>Предварительно · млн ₽</span></div>${chart(d.history,baseProfit,'Чистая прибыль по месяцам, один налоговый вариант',d.month,'#79a394')}<p class="pnl-caption">Октябрь и ноябрь — предварительные расчёты. Знак «—» означает отсутствие расчёта, а не нулевую прибыль.</p></article></section>`;
  html+=`<section class="pnl-charts"><article class="pnl-panel"><div class="pnl-panel-title"><h3>Из чего складывается прибыль</h3><span>млн ₽</span></div>${bridge(m)}<p class="pnl-caption">Расходы относятся к периоду оказания услуг. Прочий доход показан отдельно от учебной выручки.</p></article><article class="pnl-panel"><div class="pnl-panel-title"><h3>Структура операционных затрат</h3><span>${known(m.operatingExpense)?money(m.operatingExpense):'Нет начислений'}</span></div>${s.expenses.length?'<div class="pnl-costs">'+[...s.expenses].sort((a,b)=>b.amount-a.amount).map(e=>`<div><div class="pnl-cost-label"><span>${esc(e.name)}</span><strong>${money(e.amount)}</strong></div><div class="pnl-cost-track"><span style="width:${m.operatingExpense>0?e.amount/m.operatingExpense*100:0}%"></span></div><small>${pct(m.operatingExpense>0?e.amount/m.operatingExpense*100:null)} всех затрат</small></div>`).join('')+'</div>':'<div class="pnl-empty">Нет сверенного состава начисленных расходов за выбранный месяц.</div>'}</article></section>`;
  const lines=[['Выручка с НДС',m.revenueGross],['НДС в признанной выручке',m.vat],['Выручка без НДС',m.revenueNet,'total'],['Операционные расходы',m.operatingExpense],['Операционная прибыль',m.operatingProfit,'total'],['Прочие доходы',m.otherIncome],[reduced?'УСН · условное уменьшение 50%':'УСН · без уменьшения',m[taxKey()]],[s.status==='closed'?'Чистая прибыль':'Расчётная чистая прибыль',m[baseProfit],'total']];
  html+=`<section class="pnl-panel"><div class="pnl-panel-title"><h2>ОПиУ за ${esc(label(d.month))}</h2><span>Точные суммы · ₽</span></div><div class="pnl-table-wrap"><table class="pnl-table"><thead><tr><th>Показатель</th><th>Сумма</th></tr></thead><tbody>${lines.map(([title,value,cls])=>`<tr${cls?' class="pnl-total"':''}><th scope="row">${esc(title)}</th><td>${money(value,2)}</td></tr>`).join('')}</tbody></table></div><p class="pnl-caption">${esc(d.basis.tax)}</p></section>`;
  html+=`<details class="pnl-panel pnl-history"><summary>Таблица динамики и даты источников</summary><div class="pnl-table-wrap"><table class="pnl-table"><thead><tr><th>Месяц</th><th>Выручка с НДС</th><th>Начисленные расходы</th><th>Чистая прибыль</th><th>Версия</th></tr></thead><tbody>${d.history.map(r=>`<tr><th scope="row"><a href="${r.url}">${esc(label(r.month))}</a></th><td>${money(r.metrics.revenueGross,2)}</td><td>${money(r.metrics.operatingExpense,2)}</td><td>${money(r.metrics[baseProfit],2)}</td><td>${esc(date(r.asOf))}</td></tr>`).join('')}</tbody></table></div></details>`;
  const sourceLink=x=>x?.url?`<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.title)} ↗</a>`:esc(x?.title||'Источник пока не представлен');
  html+=`<section class="pnl-panel pnl-method"><h2>Источники и границы расчёта</h2><p>${sourceLink(s.revenueSource)} · версия выручки ${esc(date(s.revenueAsOf))}</p>${hasModel?'<p>'+sourceLink(s.source)+' · версия ОПиУ '+esc(date(s.asOf))+'</p>':''}<p>${esc(d.basis.revenue)}</p><p>${esc(d.basis.profit)}</p>${s.assumptions.length?'<ul>'+s.assumptions.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':''}</section>`;
  html+=`<footer class="pnl-footer">${previousLink}<a href="/cabinet?month=${d.month}#daily">Ежедневный отчёт за тот же месяц ↗</a>${nextLink}</footer>`;
  root.innerHTML=html;root.querySelector('[data-print]').addEventListener('click',()=>window.print());root.querySelector('#pnl-tax-scenario').disabled=s.status==='closed';root.querySelector('#pnl-tax-scenario').addEventListener('change',event=>{reduced=event.target.value==='reduced';render();root.querySelector('#pnl-tax-scenario').focus();});
 }
 async function load(){
  const match=/\/pnl\/(20\d{2}-\d{2})$/.exec(location.pathname),month=window.financePeriod?.getMonth()||match?.[1];if(!month||lastMonth===month)return;lastMonth=month;const id=++generation;
  root.setAttribute('aria-busy','true');
  try{const response=await fetch('/api/cabinet/pnl?month='+encodeURIComponent(month),{credentials:'same-origin',cache:'no-store'});if(response.status===401){location.replace('/?view=pnl&month='+month);return;}const value=await response.json();if(!response.ok)throw Error(value.error||'Источник недоступен');if(id!==generation)return;data=value;render();}
  catch(error){if(id===generation){lastMonth='';root.innerHTML='<p role="alert" class="pnl-notice">Не удалось получить отчёт: '+esc(error.message)+'. <a href="'+esc(location.pathname)+'">Повторить загрузку</a></p>';}}
  finally{if(id===generation)root.removeAttribute('aria-busy');}
 }
 window.addEventListener('finance:month-change',load);window.addEventListener('finance:screen-change',load);load();
})();
