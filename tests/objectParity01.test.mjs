// OBJECT-PARITY-01: domain tests ported from the preview's runTests() (docs/preview/object_screen.html).
// Same inputs and expected values. Sample data (initial(), demo portfolio) lives only in this test file.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { objectScreenSource } from './helpers/objectScreenSource.mjs'
import { rowAmount, estimateTotals, marginCalc, costForecast, CATS, readiness, nextAction, assistantContext, assistantNotes, chatReply, faqFind, TOURS, ownerBrief, invoiceSchedule, cashPosition, HELP, liveObj } from '../src/domain/objectScreen.ts'

const PROJECT_ID='26ec4c05-c9cb-4cf6-adaa-ff6823d7b9d5'
function initial(){
  return {
    project:{name:'Тестова ставба',customer:'Клієнт1',phone:'',email:'',address:'',area:'39',rooms:'4',purchase:'we',delivery:'we',start:'2026-12-01',end:'2027-02-01',budget:'350000'},
    groups:[
      {id:'g1',name:'Демонтаж і підготовка',open:true,rows:[
        {id:'r1',name:'Демонтаж старої плитки',qty:'20',unit:'м²',price:'350',mat:{amount:'1200',payer:'we',none:false}},
        {id:'r2',name:'Підготовка стін',qty:'90',unit:'м²',price:'180'},
        {id:'r3',name:'Вивіз сміття',qty:'',unit:'паушально',price:'11500'}]},
      {id:'g2',name:'Електрика і сантехніка',open:false,rows:[
        {id:'r4',name:'Прокладка кабелю',qty:'120',unit:'м.п.',price:'95',mat:{amount:'1400',payer:'we',none:false}},
        {id:'r5',name:'Розетки та вимикачі',qty:'28',unit:'шт',price:'450'},
        {id:'r6',name:'Заміна стояків',qty:'4',unit:'шт',price:'2850'},
        {id:'r7',name:'Підключення сантехприладів',qty:'5',unit:'шт',price:'1535'}]},
      {id:'g3',name:'Оздоблення і завершення',open:false,rows:[
        {id:'r8',name:'Шпаклівка стін',qty:'180',unit:'м²',price:'140',mat:{amount:'900',payer:'we',none:false}},
        {id:'r9',name:'Фарбування',qty:'180',unit:'м²',price:'95',mat:{amount:'900',payer:'we',none:false}},
        {id:'r10',name:'Укладання плитки',qty:'39',unit:'м²',price:'780',mat:{amount:'12000',payer:'customer',none:false}},
        {id:'r11',name:'Монтаж плінтусів',qty:'120',unit:'м.п.',price:'85'},
        {id:'r12',name:'Прибирання після робіт',qty:'',unit:'паушально',price:'1410'}]}
    ],
    costs:{
      materials:{label:'Додаткові матеріали',none:false,open:true,rows:[
        {id:'c1',name:'Плитка, клей, затірка',amount:'36400',payer:'we'},
        {id:'c2',name:'Кабель і електрофурнітура',amount:'14800',payer:'we'},
        {id:'c3',name:'Фарба і шпаклівка',amount:'9600',payer:'we'},
        {id:'c4',name:'Сантехприлади (купує замовник)',amount:'12000',payer:'customer'}]},
      transport:{label:'Транспорт підрядника',none:false,open:true,rows:[{id:'c5',name:'Доставка матеріалів',amount:'4500',payer:'we'}]},
      labor:{label:'Праця',none:false,open:true,rows:[
        {id:'c6',name:'Бригада демонтажу',amount:'14000',payer:'we'},
        {id:'c7',name:'Електрики',amount:'17500',payer:'we'},
        {id:'c8',name:'Плиточники',amount:'21000',payer:'we'}]},
      other:{label:'Інші витрати',none:false,open:true,rows:[{id:'c9',name:'Контейнер для сміття',amount:'5800',payer:'we'}]}
    },
    price:'', target:25,
    version:{n:1,status:'draft',sentAt:null}, approved:false, started:false, inv:['draft','draft','draft','draft']
  };
}
const DEMO_OBJ=[
 {id:'kr2',name:'Kralupy 2',alias:['kralupy','кралупи'],status:'Роботи тривають',price:64850000,margin:23.4,paid:2,of:4,note:'рахунок 3 виставлено 6 дн. тому',works:['електрика','плитка','шпаклівка','демонтаж'],lines:['кабель','плитка клей','контейнер']},
 {id:'cak',name:'Byt Čakovice',alias:['byt cakovice','byt čakovice','čakovice byt','cakovice byt'],status:'Кошторис надіслано, 3 дні без відповіді',price:41200000,margin:null,paid:0,of:0,works:['плитка','сантехніка','підлога'],lines:['сантехприлади']},
 {id:'fas',name:'Fasáda Čakovice',alias:['fasada','fasáda','фасад'],status:'Завершено',price:18640500,margin:27.1,paid:4,of:4,works:['фасад','утеплення','фарбування'],lines:['риштування','фарба фасадна']},
 {id:'fan',name:'FANDA SVITINSKYJ',alias:['fanda','фанда'],status:'Чернетка кошторису',price:46778800,margin:null,paid:0,of:0,works:['демонтаж','електрика','плитка'],lines:[]}
];
function portfolio(){ return [liveObj(initial())].concat(DEMO_OBJ) }
function t(name,fn){ test(name,()=>{ assert.equal(!!fn(),true) }) }
  var G=[{id:'a',rows:[{id:'1',name:'x',qty:'20',unit:'м²',price:'350'},{id:'2',name:'y',qty:'',unit:'паушально',price:'11500'}]}];
  t('350 × 20 = 7 000,00',function(){return rowAmount({name:'x',qty:'20',unit:'м²',price:'350'}).cents===700000});
  t('паушально 11 500 враховується як 11 500',function(){var a=rowAmount({name:'y',qty:'',unit:'паушально',price:'11500'});return a.kind==='lump'&&a.cents===1150000});
  t('кількість без ціни: не враховано',function(){return rowAmount({name:'z',qty:'5',unit:'шт',price:''}).kind==='incomplete'});
  t('порожній рядок ігнорується',function(){return rowAmount({name:'',qty:'',unit:'',price:''}).kind==='blank'});
  t('підсумок групи = 18 500,00',function(){return estimateTotals(G).total===1850000});
  t('одна неповна група не ховає суму',function(){var g=[{id:'a',rows:[{id:'1',name:'a',qty:'2',unit:'шт',price:'100'},{id:'2',name:'b',qty:'3',unit:'шт',price:''}]}];var r=estimateTotals(g);return r.total===20000&&r.incomplete.length===1});
  t('Fanda: 416 938 + 50 850 = 467 788',function(){return 41693800+5085000===46778800});
  var FC=function(k,c){return {complete:c!==false,known:k,unknown:[],review:[]}};
  t('маржа: P 162 105, C 123 600 → 23,75 %',function(){var m=marginCalc(16210500,FC(12360000),25);return Math.abs(m.m-23.7)<0.1&&m.status==='warn'});
  t('C_max = 75 % від P = 121 578,75',function(){return marginCalc(16210500,FC(12360000),25).cmax===12157875});
  t('без витрат маржа не рахується (не 100 %)',function(){return marginCalc(16210500,FC(0,false),25).state==='noCosts'});
  t('неповний прогноз: маржа не підтверджена, лише «до X %»',function(){var m=marginCalc(10000000,FC(440000,false),25);return m.state==='partial'&&Math.abs(m.maxM-95.6)<0.1&&m.room===7500000-440000});
  var W=function(mat){return [{id:'g',name:'g',rows:[{id:'a',name:'Плитка',qty:'10',unit:'м²',price:'100',mat:mat}]}]};
  var Z=function(){var c={};CATS.forEach(function(k){c[k]={label:k,rows:[],none:true}});return c};
  t('матеріали під роботою (платить підрядник) входять у прогноз',function(){var f=costForecast({groups:W({amount:'440',payer:'we',none:false}),costs:Z()});return f.known===44000&&f.matWorks===44000&&f.complete});
  t('матеріали, які платить замовник, не входять',function(){var f=costForecast({groups:W({amount:'440',payer:'customer',none:false}),costs:Z()});return f.known===0&&f.customer===44000&&f.complete});
  t('робота без матеріалів не блокує: порожні матеріали під роботою не є питанням (правило 11 груд.)',function(){var f=costForecast({groups:W(undefined),costs:Z()});return f.unknown.length===0});
  t('сума матеріалу без платника → питання «хто платить»',function(){var f=costForecast({groups:W({amount:'500',payer:'',none:false}),costs:Z()});return !f.complete&&f.unknown.length===1&&f.unknown[0].type==='payer'});
  t('прогноз витрат не блокує етап «Кошторис» і наступну дію',function(){var s0=initial();s0.price='162105';var R=readiness(s0);return !R.C.complete&&R.stages[0].done&&!R.stages[1].lock});
  t('«Без матеріалів» — підтверджений нуль',function(){var f=costForecast({groups:W({amount:'',payer:'',none:true}),costs:Z()});return f.complete&&f.known===0});
  t('порожня група витрат без «немає» → неповно',function(){var c=Z();c.labor.none=false;var f=costForecast({groups:W({amount:'',payer:'',none:true}),costs:c});return !f.complete&&f.unknown[0].type==='group'});
  t('старий запис матеріалів без підтвердження не сумується, а йде на перевірку',function(){var c=Z();c.materials={label:'m',rows:[{id:'x',name:'Плитка',amount:'1000',payer:'we'}]};var f=costForecast({groups:W({amount:'',payer:'',none:true}),costs:c});return f.known===0&&f.review.length===1&&!f.complete&&f.legacyCents===100000});
  t('підтверджений додатковий запис сумується',function(){var c=Z();c.materials={label:'m',rows:[{id:'x',name:'Клей',amount:'1000',payer:'we',checked:true}]};var f=costForecast({groups:W({amount:'',payer:'',none:true}),costs:c});return f.known===100000&&f.matExtra===100000&&f.complete});
  t('приклад: відомо 67 200,00 Kč, прогноз неповний, прибуток не рахується',function(){var f=costForecast(initial());return f.known===6720000&&f.matWorks===440000&&!f.complete&&marginCalc(16210500,f,25).state==='partial'});
  t('помічник бере ті самі підтверджені витрати, що й екран',function(){var s0=initial(),R=readiness(s0),c=assistantContext(s0,R,4,PROJECT_ID);return c.state.costs.knownCents===costForecast(s0).known&&c.state.costs.complete===false});
  t('помічник має зауваження → дзвіночок (приклад)',function(){var s0=initial(),ns=assistantNotes(s0,readiness(s0));return ns.length>=2&&ns.some(function(x){return x.n===4})});
  t('чат: бюджет і оптимізація відповідають числами екрана',function(){var a=chatReply('Чи вкладаємось у бюджет?',initial()).html,b=chatReply('Оптимізувати витрати',initial()).html;return a.indexOf('350')>-1&&b.indexOf('договірну ціну')>-1});
  t('FAQ: бюджет vs ціна договору',function(){return faqFind('Чим відрізняється бюджет від ціни договору?')[0].f.id==='budget'});
  t('FAQ: невідоме питання → чесне «не знайшов», а не вигадка',function(){var r=chatReply('який курс долара',initial());return r.html.indexOf('Не знайшов')===0&&r.support});
  t('пошук по ставбах: неоплачені → Kralupy 2',function(){return chatReply('Які ставби не оплачено?',initial(),portfolio()).html.indexOf('Kralupy 2')>-1});
  t('пошук по ставбах: де плитка → кілька ставб',function(){var h=chatReply('Де є плитка?',initial(),portfolio()).html;return h.indexOf('Kralupy 2')>-1&&h.indexOf('Byt')>-1});
  t('ставба за назвою: маржа Kralupy 23,4 %',function(){return chatReply('Яка маржа на Kralupy?',initial(),portfolio()).html.indexOf('23,4')>-1});
  t('покрокова підказка запускається з чату',function(){return chatReply('Покажи, як скласти кошторис',initial()).autoTour==='new-estimate'});
  t('кожен крок підказки має опис і селектор',function(){return TOURS.every(function(x){return x.steps.length>=2&&x.steps.every(function(s){return s.sel&&s.t&&s.d})})});
  t('аналіз для власника: рішення = перша невизначена позиція',function(){var b=ownerBrief(initial());return b.decision.kind==='review'&&/^c-/.test(b.decision.go)});
  
  t('рахунки 30/25/25/20 від 648 500: 194 550 / 162 125 / 162 125 / 129 700',function(){var s=invoiceSchedule(64850000).map(function(x){return x.cents});return s.join()==='19455000,16212500,16212500,12970000'});
  t('сума рахунків = ціні договору (остача в останньому)',function(){var s=invoiceSchedule(16210501);return s.reduce(function(a,x){return a+x.cents},0)===16210501});
  t('гроші: отримано 48 631,50, виплачено 10 000, баланс 38 631,50',function(){
    var c={a:{rows:[{amount:'10000',payer:'we',paid:true},{amount:'5000',payer:'we'}]}};
    var r=cashPosition(16210500,['paid','issued','draft','draft'],c,1500000); return r.received===4863150&&r.paidCosts===1000000&&r.balance===3863150&&r.toPay===500000; });
  t('контекст помічника без імен і контактів',function(){
    var s0=initial(); s0.project.phone='+420777123456'; s0.project.email='a@b.cz';
    var j=JSON.stringify(assistantContext(s0,readiness(s0),3,PROJECT_ID));
    return j.indexOf('420777')<0&&j.indexOf('a@b.cz')<0&&j.indexOf(s0.project.customer)<0&&j.indexOf(s0.project.name)<0&&j.indexOf(PROJECT_ID)>-1; });
  t('семи перевіркам відповідає сім підказок UA і CZ',function(){ var ok=true; for(var n=1;n<=7;n++){ ok=ok&&!!HELP[n].ua.tip&&!!HELP[n].cz.tip; } return ok; });


test('P1b: approved estimate without document price is at the work stage', () => {
  const s = initial(); s.approved = true; s.version.status = 'approved'
  const R = readiness(s)
  assert.equal(R.stages.find(stage => stage.cur)?.id, 3)
  assert.deepEqual(R.stages.map(stage => stage.done), [true, true, false, false])
  assert.equal(R.c[5].ok, false)
})

test('P1b: started project is at the invoice stage even with missing estimate checks', () => {
  const s = initial(); s.started = true; s.approved = true; s.version.status = 'approved'; s.groups = []
  const R = readiness(s)
  assert.equal(R.stages.find(stage => stage.cur)?.id, 4)
  assert.deepEqual(R.stages.map(stage => stage.done), [true, true, true, false])
  assert.equal(R.c[1].ok, false)
})

test('P1b: sent estimate completes the first two stages despite missing contact and price', () => {
  const s = initial(); s.version.status = 'sent'
  const R = readiness(s)
  assert.deepEqual(R.stages.map(stage => stage.done), [true, true, false, false])
  assert.equal(R.stages.find(stage => stage.cur)?.id, 3)
  assert.equal(R.stages[2].lock, true)
})

test('P1b: next action never requests a contract price for approved or started projects', () => {
  const s = initial(); s.version.status = 'approved'; s.approved = true
  assert.notEqual(nextAction(s, readiness(s)).t, 'Вкажіть договірну ціну')
  s.started = true; s.approved = false
  assert.notEqual(nextAction(s, readiness(s)).t, 'Вкажіть договірну ціну')
  s.started = false; s.version.status = 'draft'
  assert.equal(nextAction(s, readiness(s)).t, 'Вкажіть договірну ціну')
})

test('P1b: object screen and locked price field use the canonical contract price', () => {
  const source = objectScreenSource()
  assert.match(source, /contractPriceCents\(L\.approved_contract_cents, doc\.contractPrice\)/)
  /* Approved price wins; a draft keeps the typed text (no flicker); the owner brief gets the same price. */
  assert.match(source, /price: shownPrice\(doc\.contractPrice\)/)
  assert.match(source, /contractPriceCents\(L\.approved_contract_cents, ''\)/)
  assert.match(source, /saved=\{\{ \.\.\.savedModel\.state, price: shownPrice\(saved\.contractPrice\) \}\}/)
  assert.match(source, /value=\{locked \? S\.price : doc\.contractPrice\}/)
})
