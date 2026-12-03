(() => {
 'use strict';
 const root=document.getElementById('finance-cabinet-v2');if(!root)return;
 const section=document.createElement('section');section.id='fc-monthly';section.hidden=true;root.querySelector('main').append(section);
 const archive=document.createElement('details');archive.id='monthly-archive';archive.className='ov-panel real-section';archive.hidden=true;
 const archiveTitle=document.createElement('summary');archiveTitle.textContent='Подробная историческая сверка октября · версия 16.11.2026';archive.append(archiveTitle);
 for(const name of ['overview','pnl','cash']){const original=document.getElementById('fc-'+name);if(original)archive.append(original);}
 root.querySelector('main').append(archive);
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=v=>v===null||v===undefined?'Не определено':Number(v).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽';
 const label=m=>new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01T00:00:00Z'));
 let generation=0,lastKey='';
 function card(name,value,note=''){return `<article class="ov-kpi"><p class="ov-kpi-label">${esc(name)}</p><strong class="ov-kpi-value">${money(value)}</strong><small>${esc(note)}</small></article>`;}
 async function show(){
  const screen=location.hash.slice(1),month=window.financePeriod?.getMonth()||new URLSearchParams(location.search).get('month');
  const managed=['overview','pnl','cash'].includes(screen),historical=managed&&month==='2026-10';
  section.hidden=!managed;archive.hidden=!historical;
  for(const name of ['overview','pnl','cash']){
   const original=document.getElementById('fc-'+name);if(original)original.hidden=!(historical&&screen===name);
  }
  for(const selector of ['.fc-demo','.fc-meta']){const el=root.querySelector(selector);if(el)el.hidden=true;}
  if(!managed){generation++;lastKey='';return;}
  const key=screen+month;if(key===lastKey)return;lastKey=key;const id=++generation;
  section.innerHTML='<p role="status">Получение данных за выбранный месяц…</p>';
  try{
   const r=await fetch('/api/cabinet/monthly?month='+encodeURIComponent(month),{credentials:'same-origin',cache:'no-store'});if(r.status===401){location.replace('/');return;}const d=await r.json();if(id!==generation)return;if(!r.ok)throw Error(d.error||'Источник недоступен');
   const titles={overview:'Обзор',pnl:'ОПиУ',cash:'Деньги'},t=d.bank.totals;
   let html=`<div class="ov-heading"><h2>${titles[screen]} · ${esc(label(month))}</h2></div><p class="ov-note">${esc(d.bank.scope)} · по ${esc(d.bank.throughDate||'не определено')}. Полный периметр компании не подтверждён.</p>${d.bank.sourceWarning?'<p class="real-warning">'+esc(d.bank.sourceWarning)+'</p>':''}`;
   if(screen==='cash'){
    html+=`<p class="ov-note">${esc(d.bank.scope)} · по ${esc(d.bank.throughDate||'не определено')}. Остатки не являются прибылью.</p><div class="fc-kpis">${card('Остатки учтённых счетов',t?.cashBalance)}${card('Поступления за месяц',t?.externalIncome)}${card('Денежный поток',t?.netFlow)}</div><div class="fc-table-wrap"><table><thead><tr><th>Счёт</th><th>Валюта</th><th>Дата остатка</th><th>Остаток</th></tr></thead><tbody>${d.bank.accounts.map(a=>`<tr><td>${esc(a.name)} · ${esc(a.suffix)}</td><td>${esc(a.currency)}</td><td>${esc(a.closingDate||d.bank.throughDate)}</td><td>${Number(a.closing).toLocaleString('ru-RU',{maximumFractionDigits:2})} ${a.currency==='978'?'€':'₽'}</td></tr>`).join('')}</tbody></table></div>`;
   }else{
    html+=`<div class="fc-kpis">${card('Признанная выручка',d.revenue?.amount,d.revenue?'Рабочий реестр · версия '+d.revenue.asOf:'Нет проверенного источника за этот месяц')}${card('Чистая прибыль',null,'Закрытый расчёт отсутствует')}${card('План затрат',d.budget?.expense.total,'Бюджет выбранного месяца')}${card('Поступления на счета',t?.externalIncome,'Учтённый банковский периметр')}${card('Денежные списания',t?.externalExpense,'Это не начисленные расходы')}${card('Денежный поток',t?.netFlow,'Поступления + проценты − списания')}</div><p class="real-warning">${esc(d.note)}</p>`;
    if(d.revenue)html+=`<p class="ov-note">Рабочий реестр продуктовой команды; независимая сверка исполнения за этот месяц не завершена. <a href="${esc(d.revenue.source.url)}" target="_blank" rel="noopener noreferrer">Источник выручки ↗</a></p>`;
   }
   html+=`<p class="ov-note">Подробные операции и план-факт — в ежедневном отчёте; состав плановых затрат — в разделе «Расходы» за тот же месяц.</p>`;section.innerHTML=html;
  }catch(e){if(id===generation){lastKey='';section.innerHTML=`<p role="status">Не удалось получить данные: ${esc(e.message)}</p>`;}}
 }
 window.addEventListener('finance:screen-change',show);window.addEventListener('finance:month-change',show);
})();
