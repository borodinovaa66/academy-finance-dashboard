const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');

test('old snapshot date is scoped to the historical reports, not the platform title',()=>{
 const {injectFinanceNavigation}=require('../src/navigation');
 const html=injectFinanceNavigation('<html><head><title>Финансовый кабинет · реальные данные · 16.11.2026</title></head><body><div id="finance-cabinet-v2"><div class="fc-demo"><strong>РАБОЧИЙ СРЕЗ · 16 НОЯБРЯ 2026</strong><span>old</span></div></div></body></html>');
 assert.match(html,/<title>Финансовый кабинет<\/title>/);
 assert.doesNotMatch(html,/РАБОЧИЙ СРЕЗ/);
 assert.match(html,/Исторический отчёт/);
 assert.match(html,/16\.11\.2026/);
 assert.equal(injectFinanceNavigation(html),html);
});

for(const hash of ['', '#overview','#pnl','#cash','#daily','#budget','#expenses'])test('navigation opens the addressed report '+(hash||'(default daily)'),()=>{
 const source=fs.readFileSync(path.join(__dirname,'../public/finance-navigation.js'),'utf8');
 let opened=null;
 const expected=(hash||'#daily').slice(1);
 const buttons=Object.fromEntries(['overview','pnl','cash','daily','budget'].map(name=>['fc-tab-'+name,{getAttribute:()=> 'false',click:()=>{opened=name;}}]));
 const context={URLSearchParams,URL,CustomEvent:class{constructor(name,options){this.type=name;this.detail=options.detail;}},document:{getElementById:id=>id==='finance-navigation'?{querySelectorAll:()=>[]}:buttons[id],querySelector:()=>null},location:{pathname:'/cabinet',hash,search:'?month=2026-01',origin:'https://test.invalid'},history:{replaceState:(_a,_b,next)=>{const u=new URL(next,'https://test.invalid');context.location.hash=u.hash;context.location.search=u.search;}},window:{addEventListener:()=>{},dispatchEvent:()=>{},financeBudget:{show:s=>{opened=s;}}}};
 vm.runInNewContext(source,context);assert.equal(opened,expected);
});
