const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn}=require('node:child_process');
let proc,dir,base;
test.before(async()=>{
 dir=fs.mkdtempSync(path.join(os.tmpdir(),'finance-cabinet-test-'));
 fs.mkdirSync(path.join(dir,'private'));
 fs.writeFileSync(path.join(dir,'private','cabinet.html'),'<html><head></head><body><h1>PROTECTED_FINANCIAL_SENTINEL</h1></body></html>');
 fs.writeFileSync(path.join(dir,'private','expenses-2026-12-owner.html'),'<html><head></head><body><h1>PERSONAL_DECEMBER_TEST</h1></body></html>');
 fs.writeFileSync(path.join(dir,'private','expenses-2026-12-shared.html'),'<html><head></head><body><h1>SHARED_DECEMBER_TEST</h1></body></html>');
 fs.writeFileSync(path.join(dir,'private','budget-explorer.json'),JSON.stringify({schemaVersion:1,months:{'2026-11':{asOf:'2026-11-16',status:'draft',income:{id:'income',name:'Income',amount:100},expense:{id:'expense',name:'Expenses',amount:50,children:[{id:'pay',name:'Payroll',amount:50,personalDetail:true,children:[{id:'person',name:'PRIVATE_BUDGET_SENTINEL',amount:50}]}]}}}}));
 fs.writeFileSync(path.join(dir,'private','cash-plan.json'),JSON.stringify({schemaVersion:1,months:{'2026-11':{status:'draft',income:{kind:'cash_receipts_target',total:10,rows:[{name:'FICTIONAL_BUDGET_SENTINEL',kind:'new_sales',amount:10}]},expense:{total:5,blocks:[{name:'Test',amount:5}]}}}}));
 const port=22000+Math.floor(Math.random()*5000);base=`http://127.0.0.1:${port}`;
 proc=spawn(process.execPath,['server.js'],{cwd:path.resolve(__dirname,'..'),env:{...process.env,PORT:String(port),FINANCE_DATA_DIR:path.join(dir,'data'),FINANCE_PRIVATE_DIR:path.join(dir,'private'),SESSION_SECRET:'isolated-integration-test'},stdio:'ignore'});
 for(let i=0;i<80;i++){try{await fetch(base+'/api/auth/me');return;}catch{await new Promise(r=>setTimeout(r,50));}}
 throw new Error('Test server did not start');
});
test.after(async()=>{if(proc){proc.kill();await new Promise(r=>proc.once('exit',r));}if(dir){assert.ok(path.resolve(dir).startsWith(path.resolve(os.tmpdir())+path.sep));fs.rmSync(dir,{recursive:true,force:true});}});
async function login(role){const r=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:role,password:role+'-change-me'})});assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0];}
test('anonymous cannot fetch sensitive cabinet or daily API',async()=>{
 const r=await fetch(base+'/cabinet',{redirect:'manual'});assert.equal(r.status,302);assert.equal((await r.text()).includes('PROTECTED_FINANCIAL_SENTINEL'),false);
 assert.equal((await fetch(base+'/api/cabinet/daily?month=2026-11')).status,401);
 assert.equal((await (await fetch(base+'/private/cabinet.html')).text()).includes('PROTECTED_FINANCIAL_SENTINEL'),false);
 assert.equal((await (await fetch(base+'/private/cash-plan.json')).text()).includes('FICTIONAL_BUDGET_SENTINEL'),false);
});
test('owner sees cabinet and unknown month, administration role has no new financial access',async()=>{
 const owner=await login('owner');
 const page=await fetch(base+'/cabinet',{headers:{Cookie:owner}});assert.equal(page.status,200);assert.match(await page.text(),/PROTECTED_FINANCIAL_SENTINEL/);assert.match(page.headers.get('cache-control'),/no-store/);
 const daily=await fetch(base+'/api/cabinet/daily?month=2026-11&source=bank',{headers:{Cookie:owner}});assert.equal(daily.status,200);const data=await daily.json();assert.equal(data.totals,null);assert.equal(data.budget.income.total,10);assert.equal(data.budget.executionPercent,null);
 assert.equal((await fetch(base+'/api/cabinet/daily?month=bad',{headers:{Cookie:owner}})).status,400);
 const admin=await login('admin');assert.equal((await fetch(base+'/api/cabinet/daily?month=2026-11',{headers:{Cookie:admin}})).status,403);
});

test('budget API is protected and individual payroll is owner-only',async()=>{
 assert.equal((await fetch(base+'/api/cabinet/budget?month=2026-11')).status,401);
 assert.equal((await (await fetch(base+'/private/budget-explorer.json')).text()).includes('PRIVATE_BUDGET_SENTINEL'),false);
 const owner=await login('owner');
 const r=await fetch(base+'/api/cabinet/budget?month=2026-11',{headers:{Cookie:owner}});
 assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);assert.match(await r.text(),/PRIVATE_BUDGET_SENTINEL/);
 assert.equal((await (await fetch(base+'/api/cabinet/budget?month=2026-12',{headers:{Cookie:owner}})).json()).budget,null);
 assert.equal((await fetch(base+'/api/cabinet/budget?month=2026-99',{headers:{Cookie:owner}})).status,400);
 const accountant=await login('accountant');
 const a=await fetch(base+'/api/cabinet/budget?month=2026-11',{headers:{Cookie:accountant}});
 assert.equal(a.status,200);assert.doesNotMatch(await a.text(),/PRIVATE_BUDGET_SENTINEL/);
 const admin=await login('admin');assert.equal((await fetch(base+'/api/cabinet/budget?month=2026-11',{headers:{Cookie:admin}})).status,403);
});

test('December expense links resume after sign-in and return the correct private view', async () => {
  const route = '/cabinet/expenses/2026-12';
  const anonymous = await fetch(base + route, {redirect:'manual'});
  assert.equal(anonymous.status, 302);
  assert.equal(anonymous.headers.get('location'), '/?month=2026-12&view=expenses');
  const admin = await login('admin');
  assert.equal((await fetch(base + route, {headers:{Cookie:admin}})).status, 403);
  const viewer = await fetch(base + '/api/users', {method:'POST',
    headers:{Cookie:admin,'Content-Type':'application/json'},
    body:JSON.stringify({name:'Test viewer',role:'viewer',login:'viewer',password:'viewer-change-me'})});
  assert.equal(viewer.status, 201);
  for (const role of ['owner','viewer','accountant']) {
    const headers = {Cookie:await login(role)};
    const landing = await fetch(base + '/?view=expenses-2026-12', {headers,redirect:'manual'});
    assert.equal(landing.headers.get('location'),'/cabinet?month=2026-12#expenses');
    const report = await fetch(base + route, {headers});
    assert.equal(report.status,200);
    assert.match(report.headers.get('cache-control'),/no-store/);
    const html=await report.text();
    assert.match(html,/PROTECTED_FINANCIAL_SENTINEL/);
    if(role!=='owner')assert.doesNotMatch(html,/PERSONAL_DECEMBER_TEST/);
  }
});
test('main address opens the current daily cabinet and keeps administrative access separate',async()=>{const owner=await login('owner');const landing=await fetch(base+'/',{headers:{Cookie:owner},redirect:'manual'});assert.equal(landing.headers.get('location'),'/cabinet#daily');const admin=await login('admin');const forbidden=await fetch(base+'/cabinet',{headers:{Cookie:admin}});assert.equal(forbidden.status,403);assert.match(forbidden.headers.get('content-type'),/text\/html/);assert.match(await forbidden.text(),/Войти как собственник/);assert.equal((await fetch(base+'/api/cabinet/daily?month=2026-12',{headers:{Cookie:admin}})).status,403);});

test('finance users can move between the original plan-fact and every cabinet report',async()=>{
 const headers={Cookie:await login('owner')};
 for(const route of ['/cabinet','/cabinet/expenses/2026-12','/?legacy=1']){
  const response=await fetch(base+route,{headers});assert.equal(response.status,200);
  const html=await response.text();
  assert.match(html,/id="finance-navigation"/);
  for(const href of ['/cabinet#daily','/cabinet#overview','/cabinet#pnl','/cabinet#cash','/cabinet#budget','/cabinet#expenses'])assert.ok(html.includes('href="'+href+'"'),route+' missing '+href);
  assert.doesNotMatch(html,/План-факт со стрелками<\/a>/);
 }
 const anonymous=await fetch(base+'/?legacy=1');assert.doesNotMatch(await anonymous.text(),/id="finance-navigation"/);
 const admin=await fetch(base+'/?legacy=1',{headers:{Cookie:await login('admin')}});assert.doesNotMatch(await admin.text(),/id="finance-navigation"/);
});

test('a shared expense decision returns to its month and card after sign-in', async()=>{
 const alias='/cabinet/expenses/2026-12?review=case-example';
 const landing='/cabinet?month=2026-12&review=case-example#expenses';
 const signIn='/?month=2026-12&view=expenses&review=case-example';
 for(const entry of [alias,landing]){
  assert.equal((await fetch(base+entry,{redirect:'manual'})).headers.get('location'),signIn);
 }
 const headers={Cookie:await login('owner')};
 for(const entry of [alias,signIn]){
  assert.equal((await fetch(base+entry,{headers,redirect:'manual'})).headers.get('location'),landing);
 }
});

test('old daily and dated expense links open the unified report with their month',async()=>{
 const headers={Cookie:await login('owner')};
 for(const [route,target]of [['/?legacy=1&month=2026-01','/cabinet?month=2026-01#daily'],['/cabinet/expenses/2026-08','/cabinet?month=2026-08#expenses']]){
  const r=await fetch(base+route,{headers,redirect:'manual'});assert.equal(r.status,302);assert.equal(r.headers.get('location'),target);
 }
 const noLogin=await fetch(base+'/cabinet/expenses/2026-08',{redirect:'manual'});assert.equal(noLogin.headers.get('location'),'/?month=2026-08&view=expenses');
 assert.equal((await fetch(base+'/api/cabinet/monthly?month=2026-01')).status,401);
 assert.equal((await fetch(base+'/api/cabinet/monthly?month=2026-01',{headers:{Cookie:await login('admin')}})).status,403);
 assert.equal((await fetch(base+'/api/cabinet/monthly?month=bad',{headers})).status,400);
});

test('monthly P&L deep links retain month through sign-in and enforce financial roles',async()=>{
 const route='/cabinet/pnl/2026-11';
 const anon=await fetch(base+route,{redirect:'manual'});assert.equal(anon.status,302);assert.equal(anon.headers.get('location'),'/?month=2026-11&view=pnl');
 assert.equal((await fetch(base+'/api/cabinet/pnl?month=2026-11')).status,401);
 for(const role of ['owner','accountant','viewer']){
  const headers={Cookie:await login(role)},page=await fetch(base+route,{headers});assert.equal(page.status,200);assert.match(page.headers.get('cache-control'),/private/);assert.match(await page.text(),/finance-pnl-report/);
  const api=await fetch(base+'/api/cabinet/pnl?month=2026-11',{headers});assert.equal(api.status,200);assert.equal((await api.json()).month,'2026-11');
  assert.equal((await fetch(base+'/?month=2026-11&view=pnl',{headers,redirect:'manual'})).headers.get('location'),route);
  assert.equal((await fetch(base+'/api/cabinet/pnl?month=2026-99',{headers})).status,400);
 }
 const headers={Cookie:await login('admin')};assert.equal((await fetch(base+route,{headers})).status,403);assert.equal((await fetch(base+'/api/cabinet/pnl?month=2026-11',{headers})).status,403);
});
