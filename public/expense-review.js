(() => {
  'use strict';
  const stages = ['Сверить основание', 'Проверить до покупки', 'Пересмотреть условия', 'Провести пилот', 'Исполнить обязательство'];
  const impact = {
    correction:'Возможный дубль', reserve:'Снятие резерва', spend:'Возможное снижение платежа',
    control:'Сверка основания', terms:'Объём и условия', pilot:'Пилот процесса', protect:'Сохранить обязательство'
  };
  const types = {
    controls:['Основание и обязательства','control'], quick:['Четыре быстрые проверки','correction','spend','reserve'],
    terms:['Цена и объём','terms'], pilots:['Пилоты','pilot'], protected:['Сохранить','protect']
  };
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
  const money = n => n == null ? 'Сумма требует проверки' : fmt.format(n)+' ₽';
  const date = iso => new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(iso+'T00:00:00Z'));
  const url = (month, key='') => '/cabinet/expenses/'+encodeURIComponent(month)+(key?'?review='+encodeURIComponent(key):'');
  const link = (month,key,title,cls='') => '<a class="'+cls+'" href="'+url(month,key)+'">'+escape(title)+'</a>';
  const criterion = (label, text) => '<div><dt>'+escape(label)+'</dt><dd>'+escape(text)+'</dd></div>';
  const amountCell = (label,value,note='') => '<div class="er-value"><span>'+escape(label)+'</span><strong>'+money(value)+'</strong>'+(note?'<small>'+escape(note)+'</small>':'')+'</div>';
  const safeSource = source => {
    if (!source?.url) return '';
    try {const u=new URL(source.url);if(u.protocol!=='https:'||!['bi.mednikova.com','docs.google.com'].includes(u.hostname))return '';} catch {return '';}
    return '<a href="'+escape(source.url)+'" target="_blank" rel="noopener noreferrer">Открыть источник ↗</a>';
  };

  function create(report) {
    const m=report.month, review=report.review, ready=review?.state==='ready';
    const cases=ready?review.cases:[], index=new Map(), blockNames=new Map();
    for (const block of report.expense.children||[]) blockNames.set(block.id,block.name);
    function walk(node, parent=null) {
      index.set(node.id,{node,parent});
      for (const child of node.children||[]) walk(child,node);
    }
    walk(report.expense);
    const quick=cases.filter(c=>c.cap!=null);
    const cap=(kind)=>quick.filter(c=>!kind||c.kind===kind).reduce((sum,c)=>sum+c.cap,0);
    const linkTo=(id,title,cls='')=>link(m,id,title,cls);
    const rowName=(node,parent)=>parent?.person?parent.name+' · '+node.name:node.name;
    const empty='В выбранной группе нет рекомендаций.';
    const plan=ready?review.automationPlan:null;
    const phases=['','Быстрые проверки','Пилоты на одном процессе','Сверка нескольких систем','Сохранить основную услугу'];
    const phasesText=['','Одна выгрузка или таблица. Ошибку легко исправить до оплаты или отправки отчёта.',
      'Нужны владелец, выборка и сравнение с ручной работой. Пилот идёт параллельно с обычным процессом.',
      'Нужны несколько источников, права доступа, испытание исключений и защита продаж или непрерывности.',
      'Автоматизации поддаётся подготовка. Основную цену определяют проведение занятия, права и условия договора.'];
    const groupFor=id=>plan?.groups.find(g=>g.id===id);

    function notice() {
      if(review?.state==='outdated')return 'После оценки изменился исходный план. Рекомендации и суммы появятся после повторной сверки новой версии.';
      return 'Для этой версии бюджета разбор пока недоступен.';
    }
    function evidenceSplit(){
      return '<div class="er-values">'+
        amountCell('Возможное снижение двух платежей',cap('spend'),'До затрат на замену')+
        amountCell('Возможный дубль в плане',cap('correction'),'После сверки документов')+
        amountCell('Резерв на сервисы для контента',cap('reserve'),'Потребность уточняется')+'</div>';
    }
    function summary(node) {
      if (!review) return '';
      if (!ready) return '<div class="er-summary"><p>'+escape(notice())+'</p></div>';
      if (node.id !== report.expense.id) {
        const row=review.rows[node.id];
        if(row)return '<div class="er-summary er-mini"><h3>Рекомендация по строке</h3><p>'+escape(row.verdict)+' · '+escape(row.when)+'</p>'+linkTo(node.id,'Открыть основания и условия решения →')+'</div>';
        const blockCases=cases.filter(c=>c.block===node.id);
        if(blockCases.length)return '<div class="er-summary er-mini"><h3>Решения по разделу</h3>'+linkTo('block-'+node.id,'Показать рекомендации по разделу «'+node.name+'» →')+'</div>';
        return '';
      }
      return '<section class="er-summary"><div class="er-summary-head"><div><h3>Что проверить до следующей оплаты</h3>'+
        '<p>Четыре гипотезы затрагивают до <strong>'+money(cap())+'</strong> декабрьского плана. Подтверждённая экономия по журналу — <strong>'+money(review.confirmed)+'</strong>.</p></div>'+
        linkTo('decisions','Все рекомендации →','er-primary')+'</div>'+evidenceSplit()+
        '<div class="er-small-links">'+linkTo('case-consulting','Сверка рекламного консалтинга')+
        linkTo('case-ad-platforms','Проверка площадок до размещения')+linkTo('case-payroll-pilot','Пилот по ФОТ')+
        (plan?linkTo('automation','План автоматизации по всем расходам →'):'')+'</div></section>';
    }
    function navigation(key){
      const current=key==='register'||/^r\d+$/.test(key)?'register':key==='method'?'method':key==='automation'||key.startsWith('auto-')?'automation':'decisions';
      return '<nav class="er-tabs" aria-label="Разделы анализа">'+
        [['decisions','Очередь решений'],...(plan?[['automation','Автоматизация']]:[]),['register','Все строки'],['method','Как оценивали']].map(([id,title])=>
          '<a href="'+url(m,id)+'" '+(current===id?'aria-current="page"':'')+'>'+title+'</a>').join('')+'</nav>';
    }
    function priority(c) {
      return '<span class="er-priority er-p'+c.priority+'">P'+c.priority+' · '+escape(stages[c.priority])+'</span>';
    }
    function caseTile(c){
      const right=c.cap!=null?'До '+money(c.cap):c.kind==='protect'?'Защитить обязательство':c.kind==='control'?'Проверить основание':'Эффект требует расчёта';
      return '<a class="er-case" href="'+url(m,'case-'+c.id)+'"><div><span class="er-context">'+escape(blockNames.get(c.block))+' · '+escape(c.when)+'</span><strong>'+escape(c.title)+'</strong>'+
        '<span class="er-context">'+escape(c.owner)+'</span></div><div class="er-case-effect"><strong>'+escape(right)+'</strong><span>'+escape(c.cap!=null?impact[c.kind]:c.base==null?'Проверить процесс':'В плане '+money(c.base))+'</span></div><span aria-hidden="true">→</span></a>';
    }
    function decisionList(key){
      const block=key.startsWith('block-')?key.slice(6):'';
      if(block&&!blockNames.has(block))return missing();
      const all=block?cases.filter(c=>c.block===block):cases;
      const selector='<nav class="er-chips" aria-label="Раздел бюджета">'+[['','Все блоки'],...blockNames].map(([id,label])=>
        '<a href="'+url(m,id?'block-'+id:'decisions')+'" '+(block===id?'aria-current="page"':'')+'>'+escape(label)+'</a>').join('')+'</nav>';
      const groups=Object.entries(types).map(([id,[label,...kinds]])=>{
        const list=all.filter(c=>kinds.includes(c.kind)).sort((a,b)=>a.priority-b.priority);
        if(!list.length)return '';
        return '<section class="er-group" id="er-group-'+id+'"><h3>'+escape(label)+' <small>'+list.length+'</small></h3>'+list.map(caseTile).join('')+'</section>';
      }).join('');
      const lead=block?
        '<p class="er-lead">Рекомендации по разделу «'+escape(blockNames.get(block))+'».</p>':
        '<div class="er-intro"><div><h3>До ближайших платежей</h3><p>До нового рекламного размещения подтвердите площадки. До расчёта ФОТ сверьте базу начислений. По двум строкам консалтинга проверьте, какой результат принят по каждой.</p><div class="er-small-links">'+
        cases.filter(c=>['ad-platforms','payroll-charges'].includes(c.id)&&c.base!=null).map(c=>linkTo('case-'+c.id,(c.id==='ad-platforms'?'Рекламные площадки':'Начисления ФОТ')+' · '+money(c.base)+' в плане')).join('')+'</div></div>'+
        '<div class="er-confirmed"><span>Подтверждённая экономия</span><strong>'+money(review.confirmed)+'</strong><small>По журналу решений</small></div></div>'+
        '<p class="er-lead"><strong>До '+money(cap())+'</strong> по четырём совместимым проверкам.</p>'+evidenceSplit();
      return lead+selector+(groups||'<p>'+empty+'</p>');
    }
    function sourceRow(id){
      const hit=index.get(id);
      if(!hit)return '';
      const {node,parent}=hit,r=review.rows[id];
      return '<a class="er-record" data-er-block="'+escape(r.block)+'" data-er-priority="'+r.priority+'" href="'+url(m,id)+'"><div><strong>'+escape(rowName(node,parent))+'</strong>'+
        '<small>'+escape(node.dept)+' · '+escape(node.code||('BI-'+String(node.row).padStart(3,'0')))+'</small>'+
        '<span>'+escape(r.verdict)+'</span></div><div><strong>'+money(node.amount)+'</strong><small>P'+r.priority+' · '+escape(stages[r.priority])+'</small></div><span aria-hidden="true">→</span></a>';
    }
    function caseView(c){
      const scope=c.base==null?'':amountCell('План связанных строк',c.base);
      const effect=c.cap!=null?amountCell(impact[c.kind]+' · до',c.cap,'Условный предел на декабрь'):'<div class="er-value"><span>Денежный эффект</span><strong class="er-text-value">'+(c.kind==='protect'?'Обязательство защищено':c.kind==='control'?'Проводится сверка':'Требуется расчёт')+'</strong></div>';
      return '<article class="er-detail">'+priority(c)+'<h3 class="er-title">'+escape(c.title)+'</h3><p class="er-action">'+escape(c.action)+'</p>'+
        '<div class="er-values er-pair">'+scope+effect+'</div><dl class="er-facts">'+
        criterion('Что проверить',c.evidence)+criterion('Кто может подтвердить',c.owner)+criterion('Когда вернуться с решением',c.when)+
        criterion('Риск и тяжесть',c.risk+' Предварительная тяжесть '+c.severity+' из 4.')+criterion('Как восстановить работу',c.rollback)+
        criterion('Статус','Рекомендация ИИ к проверке. Для утверждения нужны основания и решение владельца бюджета.')+'</dl>'+
        '<h4>Строки, на которых основан вывод</h4>'+(c.refs.length?c.refs.map(sourceRow).join(''):
          '<p>Рекомендация относится к ФОТ. Именные строки открываются в роли собственника.</p>')+
        (c.id==='tax-calendar'?'<p class="er-note">УСН отражён в расходах как «сумма не указана».</p>':'')+
        (c.id==='ad-platforms'?'<div class="er-small-links"><a href="https://epp.genproc.gov.ru/ru/proc_77/activity/legal-education/about-law/e5653962/" target="_blank" rel="noopener noreferrer">Разъяснение прокуратуры о 72-ФЗ ↗</a></div>':'')+
        '<div class="er-copy"><button type="button" class="er-copy-button">Скопировать поручение на проверку</button><span role="status" aria-live="polite"></span></div>'+
        '</article>';
    }
    function bindCopy(container,c){
      const box=container.querySelector('.er-copy');
      if(!box)return;
      box.querySelector('button').addEventListener('click',async()=>{
        const draft=['Прошу проверить предложение по бюджету. '+c.title+'.',c.action,'Что сверить — '+c.evidence,
          'Кого привлечь к сверке — '+c.owner+'. Срок проверки — '+c.when+'.',
          c.cap==null?'Ожидаемый результат — расчёт эффекта либо подтверждение обязательства.':'Условный предел — '+money(c.cap)+'. Вид результата — '+impact[c.kind]+'.',
          'Риск — '+c.risk,'Возврат — '+c.rollback,'По итогам прошу дать основание и вариант решения на согласование.',
          new URL(url(m,'case-'+c.id),location.origin).href].join('\n\n');
        const output=box.querySelector('[role=status]');output.replaceChildren();
        try {await navigator.clipboard.writeText(draft);output.textContent='Поручение скопировано.';}
        catch {
          output.textContent='Выделенный текст можно скопировать.';
          const field=document.createElement('textarea');field.readOnly=true;field.value=draft;field.setAttribute('aria-label','Текст поручения на проверку');output.append(field);field.focus();field.select();
        }
      });
    }
    function registry(){
      const ids=Object.keys(review.rows).sort((a,b)=>index.get(a).node.row-index.get(b).node.row);
      return '<p class="er-lead">Оценены '+review.totalRows+' строки декабрьской выгрузки, включая нулевую контрольную строку. '+
        (ids.length!==review.totalRows?'В этой роли доступны '+ids.length+' построчных оценок. Именной ФОТ закрыт.':'Каждая строка имеет срок проверки, оценку риска и условие решения.')+'</p>'+
        '<div class="er-filters"><label>Блок<select data-er-filter="block"><option value="">Все блоки</option>'+[...blockNames].filter(([id])=>ids.some(k=>review.rows[k].block===id)).map(([id,name])=>
          '<option value="'+escape(id)+'">'+escape(name)+'</option>').join('')+'</select></label><label>Очередь<select data-er-filter="priority"><option value="">Все приоритеты</option>'+
        stages.map((s,i)=>'<option value="'+i+'">P'+i+' · '+escape(s)+'</option>').join('')+'</select></label></div>'+
        '<p class="er-note" data-er-count role="status" aria-live="polite"></p><div>'+ids.map(sourceRow).join('')+'</div>';
    }
    function updateFilters(container) {
      const block=container.querySelector('[data-er-filter="block"]'),priorityFilter=container.querySelector('[data-er-filter="priority"]');
      if(!block||!priorityFilter)return;
      let n=0,cents=0;
      for (const el of container.querySelectorAll('[data-er-block]')) {
        el.hidden=Boolean(block.value&&el.dataset.erBlock!==block.value||priorityFilter.value&&el.dataset.erPriority!==priorityFilter.value);
        if(!el.hidden){n++;const id=new URL(el.href).searchParams.get('review');cents+=Math.round(index.get(id).node.amount*100);}
      }
      container.querySelector('[data-er-count]').textContent=n?'Строк в выборке — '+n+' · сумма по плану '+money(cents/100):'По выбранным условиям строк нет.';
    }
    function rowView(id){
      const {node,parent}=index.get(id),r=review.rows[id],related=cases.filter(c=>c.refs.includes(id));
      const process=groupFor(r.automation?.process);
      return '<article class="er-detail">'+priority(r)+'<h3 class="er-title">'+escape(rowName(node,parent))+'</h3><p class="er-action">'+escape(r.verdict)+'</p>'+
        '<div class="er-values er-pair">'+amountCell('Строка декабрьского плана',node.amount)+'<div class="er-value"><span>Подразделение</span><strong class="er-text-value">'+escape(node.dept)+'</strong></div></div>'+
        '<dl class="er-facts">'+criterion('Что проверить',r.check)+criterion('Условие решения',r.gate)+criterion('Срок',r.when)+criterion('Тяжесть последствий',r.severity+' из 4, предварительная оценка')+
        criterion('Восстановление',r.rollback)+criterion('Описание в бюджете',node.desc||'В форме описание отсутствует.')+
        criterion('Исходная строка',(node.code||('BI-'+String(node.row).padStart(3,'0')))+' · '+(node.source?.cell||('Детализация, строка '+node.row)))+'</dl><div class="er-small-links">'+safeSource(node.source)+linkTo('register','К реестру строк')+'</div>'+
        (process?'<section class="er-process-link"><h4>Участок для автоматизации</h4><p>'+escape(r.automation.task)+'</p>'+linkTo('auto-'+process.id,'План № '+process.rank+' · '+process.title+' →')+'</section>':'')+
        (related.length?'<h4>Связанные решения</h4>'+related.map(caseTile).join(''):'')+'</article>';
    }
    function processRows(group){
      return Object.entries(review.rows).filter(([,r])=>r.automation?.process===group.id)
        .sort(([a],[b])=>index.get(a).node.row-index.get(b).node.row);
    }
    function measurement(){
      const fields=[['volume','Операций за месяц'],['before','Минут на операцию до пилота'],['after','Минут после, включая проверку'],
        ['avoided','Устранимые выплаты за месяц, ₽'],['running','Поддержка, проверка и потеря маржи за месяц, ₽'],['initial','Разовые затраты на внедрение и переход, ₽']];
      return '<details class="er-disclosure"><summary>Рассчитать свой сценарий</summary><p>Введите замеры для одного процесса. Поля можно заполнить отдельно для часов и денег. Для измеренного нуля введите 0. Расчёт выполняется в этой вкладке.</p>'+
        '<div class="er-calc">'+fields.map(([id,label])=>'<label>'+escape(label)+'<input type="number" min="0" step="any" inputmode="decimal" data-er-input="'+id+'"></label>').join('')+'</div>'+
        '<p data-er-time aria-live="polite">Для оценки часов нужны объём и длительность до и после.</p><p data-er-money aria-live="polite">Для оценки денег нужны три стоимостных показателя.</p>'+
        '<small>Сценарий предполагает три одинаковых месяца. Разовую отмену покупки считайте один раз. В затраты включайте только добавленную стоимость, без повторного счёта одних и тех же часов.</small></details>';
    }
    function bindMeasurement(container){
      const inputs=container.querySelectorAll('[data-er-input]');
      if(!inputs.length)return;
      const update=()=>{
        const values=Object.fromEntries(Array.from(inputs,i=>[i.dataset.erInput,i.value!==''&&i.validity.valid&&Number.isFinite(i.valueAsNumber)?i.valueAsNumber:null]));
        const {volume,before,after,avoided,running,initial}=values;
        const time=container.querySelector('[data-er-time]'),cash=container.querySelector('[data-er-money]');
        if([volume,before,after].every(x=>x!=null)){
          const hours=volume*(before-after)/60;
          time.textContent=(hours<0?'Дополнительная нагрузка':'Высвобождаемое время')+' за месяц — '+fmt.format(Math.abs(hours))+' ч.';
        }else time.textContent='Для оценки часов нужны объём и длительность до и после.';
        if([avoided,running,initial].every(x=>x!=null)){
          const net=avoided-running;
          const recovery=initial===0?'':net>0?' · Окупаемость внедрения '+fmt.format(initial/net)+' мес.':' · При этих условиях внедрение не окупается.';
          cash.textContent='Чистый эффект за обычный месяц '+money(net)+' · За три месяца с внедрением '+money(3*net-initial)+recovery;
        }else cash.textContent='Для оценки денег нужны три стоимостных показателя.';
      };
      for(const field of inputs)field.addEventListener('input',update);
    }
    function automationIndex(){
      const {scope,groups,first}=plan;
      const counts=scope.counts;
      const summary=amountCell('Вознаграждение персонала',scope.totals.payroll,scope.payrollNote)+
        amountCell('Сервисы и подрядчики',scope.totals.services,counts.services+' строк')+
        amountCell('Реклама с подрядчиками',scope.totals.advertising,counts.advertising+' строк');
      const lists=phases.slice(1).map((phase,i)=>{
        const matches=groups.filter(g=>g.phase===i+1);
        return '<section class="er-group er-wave"><h3>'+escape(phase)+'</h3><p class="er-note">'+escape(phasesText[i+1])+'</p>'+
          matches.map(g=>'<a class="er-ranking" href="'+url(m,'auto-'+g.id)+'"><span class="er-rank" aria-label="Приоритет '+g.rank+'">'+g.rank+'</span><div><strong>'+escape(g.title)+'</strong><span>'+escape(g.effort)+'</span></div><small>'+escape(g.kind)+'</small><b aria-hidden="true">→</b></a>').join('')+'</section>';
      }).join('');
      return '<article class="er-detail"><h3 class="er-title">План автоматизации расходов</h3>'+
        '<p class="er-action">Разобраны '+scope.count+' строк на <strong>'+money(scope.total)+'</strong>. Из расходов выделены операции, которые можно упростить кодом, правилами или ИИ. Сумма строки показывает масштаб процесса. Денежный эффект нужно подтвердить изменением платежей.</p>'+
        '<div class="er-values">'+summary+'</div><p class="er-note">Ещё '+money(scope.payrollCharges)+' в ФОТ бюджета помечены как налоги по договорам. Они остаются в ФОТ, а в сумму анализируемых операций входят только вознаграждения. Налоги бизнеса исключены из этой оценки.</p>'+
        '<div class="er-first"><strong>'+escape(first.title)+'</strong><p>'+escape(first.why)+' Подтверждённая экономия по журналу на '+date(review.asOf)+' — '+money(review.confirmed)+'.</p>'+
        '<div class="er-small-links">'+linkTo('auto-'+first.id,'Открыть первый пилот →')+linkTo('auto-'+first.payrollPilot,'Первый пилот по ФОТ →')+'</div></div>'+
        '<details class="er-disclosure"><summary>Как устроен рейтинг и как признать экономию</summary><dl class="er-facts">'+
        criterion('Порядок','В начале — простые, обратимые проверки с доступными данными и ближайшим решением. Затем идут процессы одного отдела, после них — стыки систем и участки с высокой ценой ошибки. Договорные и физические обязательства проверяются отдельно. Ранг и трудоёмкость — экспертная оценка первого пилота.')+
        criterion('Привязка','Каждая расходная строка отнесена к одному основному процессу. Для сотрудников это гипотеза по роли и функции. Человек может участвовать в нескольких процессах. Распределение времени уточняет руководитель по замеру.')+
        criterion('Стоимость пилота','Трудозатраты включают подготовку выгрузки, настройку, испытание и ручную приёмку. Для первых проверок достаточно имеющихся инструментов. Перед подключением платного API или покупкой лицензии владелец добавляет их цену к расчёту. Сроки отсчитываются после получения данных.')+
        criterion('Сверка источников','Суммы и статьи взяты из декабрьского плана BI. Регламенты Академии и материалы пилотов показывают, что стоит переиспользовать. Работу интеграции, качество, права доступа и текущую нагрузку проверяют на выбранной выборке.')+
        criterion('Замер','До старта зафиксировать объём, качество и ручное время. Для ежедневной рутины взять пять рабочих дней. На пилоте считать подготовку, проверку человеком и переделки. Часы за месяц равны числу операций, умноженному на разницу минут и делённому на 60.')+
        criterion('Финансовое решение','От различия сопоставимых выплат до и после вычесть расходы на внедрение, поддержку, проверку и утраченную маржу. Зафиксировать дату, основание, новый объём и первый изменившийся счёт. Для ФОТ нужны изменения оплачиваемых часов, смен, договора либо отдельная запись о предотвращённом найме. Неиспользованный лимит учитывать отдельно.')+
        criterion('Когда остановиться','Владелец сравнивает результат с критериями карточки. Если качество падает или проверка съедает выигрыш, оставить ручной маршрут. Перед разработкой масштабной версии согласовать расчёт за 90 дней.')+
        '</dl></details></article>'+lists+measurement();
    }
    function processView(g){
      const rows=processRows(g);
      const base=rows.reduce((s,[id])=>s+Math.round(index.get(id).node.amount*100),0)/100;
      const sourceLinks=g.sources.map(key=>{
        const s=plan.sources[key];
        if(!s)return '';
        try{const u=new URL(s[1]);if(u.protocol!=='https:'||!['bx.praktiki.pro','hr.academy-management.ru','www.finops.org','developers.google.com','docs.n8n.io'].includes(u.hostname))return '';}catch{return '';}
        return '<a href="'+escape(s[1])+'" target="_blank" rel="noopener noreferrer">'+escape(s[0])+' ↗</a>';
      }).join('');
      const items=rows.map(([id,r])=>{
        const {node,parent}=index.get(id);
        return '<a class="er-process-row" href="'+url(m,id)+'"><div><strong>'+escape(rowName(node,parent))+'</strong><small>'+escape(node.dept)+' · '+escape(node.code||('BI-'+String(node.row).padStart(3,'0')))+'</small>'+
          '<span>'+escape(r.automation.task)+'</span></div><strong>'+money(node.amount)+'</strong><b aria-hidden="true">→</b></a>';
      }).join('');
      return '<article class="er-detail">'+linkTo('automation','← Все процессы по приоритету')+'<p class="er-context">Приоритет '+g.rank+' из '+plan.groups.length+' · '+escape(phases[g.phase])+'</p>'+
        '<h3 class="er-title">'+escape(g.title)+'</h3><p class="er-action">'+escape(g.exercise)+'</p>'+
        '<div class="er-first"><strong>Как это меняет расход</strong><p>'+escape(g.cash)+'</p></div>'+
        '<dl class="er-facts">'+criterion('Насколько поддаётся автоматизации',g.feasibility)+criterion('Что уже есть',g.reuse)+criterion('Кто проверяет',g.owner)+criterion('Трудоёмкость и срок первого пилота',g.effort)+
        criterion('Как проверить результат',g.test)+criterion('Риск и возврат к ручной работе',g.limit)+'</dl>'+
        '<h4>Строки декабрьского бюджета</h4>'+(rows.length?'<p class="er-note">'+(report.personalDetailVisible?'План связанных строк':'План доступных строк без персонального ФОТ')+' — '+money(base)+'.</p>':'')+
        (!report.personalDetailVisible?'<p class="er-note">Именные строки ФОТ и их распределение видит собственник.</p>':'')+
        items+(sourceLinks?'<h4>Основания и действующие инструменты</h4><div class="er-small-links">'+sourceLinks+'</div>':'')+
        '</article>'+measurement();
    }
    function method(){
      return '<article class="er-detail"><h3 class="er-title">Как принимается решение по расходу</h3>'+
        '<dl class="er-facts">'+criterion('1. Установить основание','Сверяем период, код, назначение, договор и статус заказа. Взятое обязательство, резерв и уже оплаченная услуга требуют разных действий.')+
        criterion('2. Сравнить варианты','Оставить расход, уменьшить цену или объём, отказаться от продления, испытать замену либо сохранить обязательство. Для переноса платежа отдельно указываем новую дату.')+
        criterion('3. Посчитать эффект','За месяц и 90 дней из устранимых выплат вычитаем замену, внедрение, выход и потерянную маржу. Подписки и крупные изменения сравниваем за одинаковый срок. В сумму четырёх быстрых проверок каждый кандидат входит один раз. Остальные карточки могут охватывать общие строки.')+
        criterion('4. Оценить последствия','Тяжесть 1 — небольшие внутренние неудобства, 2 — локальная задержка, 3 — ощутимый ущерб клиентам или продажам, 4 — критическое обязательство, данные или непрерывность. Вероятность, возможный простой и стоимость возврата требуют подтверждения владельца процесса.')+
        criterion('5. Назначить срок и проверку','Сначала проверяем необратимые обязательства и ближайшие списания. Для пилота заранее фиксируем критерий качества, срок наблюдения и способ возврата.')+
        criterion('6. Подтвердить деньги','Гипотеза → проверено → к утверждению → утверждено → выполнено → эффект подтверждён. Сохраняем основание, сумму до и после и подтверждение платежа. Часы автоматизации становятся экономией при уменьшении оплачиваемого объёма работы или согласованном отказе от ранее запланированного найма.')+
        '</dl><h4>Источники</h4><p>План BI и декабрьский реестр оценок от '+date(review.asOf)+'. Лист платежей в исходной выгрузке пуст. Статус экономии определён по журналу решений на эту дату.</p><div class="er-small-links">'+
        safeSource(report.sources?.[0])+'<a href="https://www.accaglobal.com/gb/en/student/exam-support-resources/fundamentals-exams-study-resources/f5/technical-articles/relevant-costs.html" target="_blank" rel="noopener noreferrer">ACCA · какие выплаты меняет решение ↗</a>'+
        '<a href="https://www.finops.org/framework/capabilities/licensing-saas/" target="_blank" rel="noopener noreferrer">FinOps Foundation · лицензии и подписки ↗</a>'+
        '<a href="https://www.gov.uk/government/publications/the-green-book--2/the-green-book-2026" target="_blank" rel="noopener noreferrer">HM Treasury · оценка вариантов и рисков ↗</a></div></article>';
    }
    function missing(){return '<p class="er-lead">Для выбранного месяца и уровня доступа эта карточка недоступна.</p>'+linkTo('decisions','К доступным рекомендациям');}
    function render(container,key){
      if(!ready){container.innerHTML='<div class="er-detail"><p>'+escape(notice())+'</p>'+linkTo('','Вернуться к расходам')+'</div>';return;}
      let body;
      if(key==='decisions'||key.startsWith('block-'))body=decisionList(key);
      else if(key==='method')body=method();
      else if(key==='register')body=registry();
      else if(key==='automation'&&plan)body=automationIndex();
      else if(key.startsWith('auto-')&&plan){const g=groupFor(key.slice(5));body=g?processView(g):missing();}
      else if(key.startsWith('case-')){const c=cases.find(x=>x.id===key.slice(5));body=c?caseView(c):missing();}
      else if(Object.hasOwn(review.rows,key)&&index.has(key))body=rowView(key);
      else body=missing();
      container.innerHTML='<div class="er-top">'+linkTo('','← Расходы за месяц')+'<span>Рекомендации ИИ · '+date(review.asOf)+'</span></div>'+navigation(key)+body;
      if(key.startsWith('case-'))bindCopy(container,cases.find(c=>c.id===key.slice(5)));
      if(plan&&(key==='automation'||key.startsWith('auto-')))bindMeasurement(container);
      if(key==='register'){
        for(const select of container.querySelectorAll('[data-er-filter]'))select.addEventListener('change',()=>updateFilters(container));
        updateFilters(container);
      }
    }
    return {summary,render};
  }
  window.financeExpenseReview={create,url};
})();
