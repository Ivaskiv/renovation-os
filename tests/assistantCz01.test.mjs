import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
const os = await vite.ssrLoadModule('/src/domain/objectScreen.ts')
await vite.close()
const cyr = /[\u0400-\u04FF]/

/* Sample object, copied from tests/objectParity01.test.mjs; plus an unconfirmed group like on the screenshot. */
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
function sample() { return initial() }

test('the Czech panel gets Czech notes; names stay as typed; Ukrainian reads naturally', () => {
  const s = sample()
  const R = os.readiness(s)
  const ua = os.assistantNotes(s, R, 'ua'), cz = os.assistantNotes(s, R, 'cz')
  assert.equal(ua.length, cz.length)
  assert.ok(cz.length > 0, 'sample has notes')
  for (const n of cz) {
    const withoutNames = n.t.replace(/„[^“]*“/g, '')
    assert.doesNotMatch(withoutNames, cyr, 'Czech note has no Ukrainian words: ' + n.t)
  }
  for (const n of ua) assert.doesNotMatch(n.t, /Уточніть підтвердіть/, 'no «Уточніть підтвердіть»')
})

test('chat answers in Czech list Czech notes', () => {
  const html = os.chatReply('Що треба уточнити?', sample(), undefined, 'cz').html
  const lis = [...html.matchAll(/<li>(.*?)<\/li>/g)].map(m => m[1].replace(/„[^“]*“/g, ''))
  for (const li of lis) if (/Upřesněte|Potvrďte|Marže|Cena|Chybí|Zadejte|Nezapočítané|Známé|Staré/.test(li)) assert.doesNotMatch(li, cyr)
})

test('group label is a request itself; other unknowns get «Уточніть / Upřesněte»', () => {
  assert.equal(os.unkLabel({ type: 'group', name: 'Додаткові матеріали' }, true), 'potvrďte „Додаткові матеріали“: částka, nebo „žádné“')
  const src = readFileSync(new URL('../src/domain/objectScreen.ts', import.meta.url), 'utf8')
  assert.match(src, /u\.type === 'group' \? label\.charAt\(0\)\.toUpperCase\(\)/)
})

test('the drawer greets in its own language and names the assistant', () => {
  const src = readFileSync(new URL('../src/features/objectScreen/AssistantDrawer.tsx', import.meta.url), 'utf8')
  assert.match(src, /assistantNotes\(S, R, lang\)/); assert.match(src, /assistantNotes\(S, R, language\)/)
  assert.match(src, /tady Metrinka/); assert.match(src, /я Рулетка/)
  assert.match(src, /cz \? 'Metrinka' : 'Рулетка'/)
  assert.match(readFileSync(new URL('../src/features/objectScreen/ObjectScreen.tsx', import.meta.url), 'utf8'), /chatReply\(q, S, undefined, lang\)/)
})
