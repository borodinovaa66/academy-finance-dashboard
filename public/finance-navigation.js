(() => {
 'use strict';
 const nav=document.getElementById('finance-navigation');if(!nav)return;
 const selector=document.getElementById('finance-month'),current=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit'}).format(new Date());
 const valid=m=>/^20\d{2}-(0[1-9]|1[0-2])$/.test(m||'')&&m>='2026-01'&&m<=current;
 const initial=new URLSearchParams(location.search).get('month');
 let month=valid(initial)?initial:current;
 function setMonth(value){if(!valid(value))return;month=value;if(selector)selector.value=month;sync();window.dispatchEvent(new CustomEvent('finance:month-change',{detail:{month}}));}
 window.financePeriod={getMonth:()=>month,setMonth};if(selector){selector.value=month;selector.addEventListener('change',()=>setMonth(selector.value));}
 const screens=['overview','pnl','cash','daily','budget','expenses'];let syncing=false;
 function sync(){
  if(syncing)return;syncing=true;
  try{
   const requested=location.hash.slice(1),screen=screens.includes(requested)?requested:'daily';
   if(location.pathname==='/cabinet'){
    const previous=new URLSearchParams(location.search),key=previous.get('review')||'';
    const review=screen==='expenses'&&previous.get('month')===month&&/^[a-z][a-z0-9-]{0,40}$/.test(key)?'&review='+key:'';
    history.replaceState(null,'','?month='+month+review+'#'+screen);
    if(['budget','expenses'].includes(screen)&&window.financeBudget)window.financeBudget.show(screen);
    else{const button=document.getElementById('fc-tab-'+screen);if(button&&button.getAttribute('aria-selected')!=='true')button.click();}
    window.dispatchEvent(new CustomEvent('finance:screen-change',{detail:{screen,month}}));
   }
   for(const link of nav.querySelectorAll('a')){
    const target=new URL(link.getAttribute('href'),location.origin);target.searchParams.set('month',month);link.setAttribute('href',target.pathname+target.search+target.hash);
    if(target.hash==='#'+screen)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
   }
  }finally{syncing=false;}
 }
 window.addEventListener('hashchange',sync);
 window.addEventListener('popstate',()=>{const value=new URLSearchParams(location.search).get('month');if(valid(value))setMonth(value);else sync();});
 const root=document.getElementById('finance-cabinet-v2');if(root)root.addEventListener('click',event=>{if(event.target.closest('button[data-screen], #fc-tab-budget'))sync();});
 sync();window.dispatchEvent(new CustomEvent('finance:month-change',{detail:{month}}));
})();
