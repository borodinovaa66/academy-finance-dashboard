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

for(const hash of ['', '#overview','#pnl','#cash','#daily','#budget'])test('navigation opens the addressed report '+(hash||'(default daily)'),()=>{
 const source=fs.readFileSync(path.join(__dirname,'../public/finance-navigation.js'),'utf8');
 let opened=null;
 const expected=(hash||'#daily').slice(1);
 const buttons=Object.fromEntries(['overview','pnl','cash','daily','budget'].map(name=>['fc-tab-'+name,{getAttribute:()=> 'false',click:()=>{opened=name;}}]));
 const context={document:{getElementById:id=>id==='finance-navigation'?{querySelectorAll:()=>[]}:buttons[id],querySelector:()=>null},location:{pathname:'/cabinet',hash},history:{replaceState:(_a,_b,next)=>{context.location.hash=next;}},window:{addEventListener:()=>{}}};
 vm.runInNewContext(source,context);assert.equal(opened,expected);
});
