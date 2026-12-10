import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWebhookHandler, createTelegramCall } from '../supabase/functions/telegram-bot/core.ts'

const settings = { secret: 'test-secret', miniAppUrl: 'https://example.com/app' }
const update = (id, text) => ({ update_id: id, message: { text, chat: { id: 123, type: 'private' } } })
const request = (body, secret = 'test-secret') => new Request('https://localhost/webhook', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': secret }, body: JSON.stringify(body) })

test('plain start sets the Mini App menu and four reply keys', async () => {
 const calls=[]; const handler=createWebhookHandler(settings, async(method, body)=>calls.push({method,body}))
 assert.equal((await handler(request(update(1, '/start')))).status,200)
 assert.deepEqual(calls.map(x=>x.method),['setChatMenuButton','sendMessage'])
 assert.deepEqual(calls[0].body.menu_button,{type:'web_app',text:'Відкрити',web_app:{url:'https://example.com/app'}})
 assert.deepEqual(calls[1].body.reply_markup.keyboard.flat().map(x=>x.text),['Калькулятор',"Мій об'єкт",'Рахунки','Власнику'])
})
test('company start accepts a deep link token and uses a stub', async () => {
 const calls=[]; const handler=createWebhookHandler(settings, async(method, body)=>calls.push({method,body}))
 assert.equal((await handler(request(update(2,'/start c_example-token')))).status,200)
 assert.match(calls[1].body.text,/^Це бот компанії Тестова компанія/)
})
test('wrong or missing secret is rejected before processing', async () => {
 let count=0; const handler=createWebhookHandler(settings,async()=>count++)
 assert.equal((await handler(request(update(3,'/start'),'wrong'))).status,401)
 assert.equal((await handler(new Request('https://localhost/webhook',{method:'POST',body:'{}'}))).status,401)
 assert.equal(count,0)
})
test('same update id, including concurrent duplicates, is answered once per instance', async () => {
 let count=0; const handler=createWebhookHandler(settings,async()=>{ count++; await new Promise(resolve=>setTimeout(resolve,5)) })
 const results=await Promise.all([handler(request(update(4,'hello'))),handler(request(update(4,'hello')))])
 assert.deepEqual(results.map(x=>x.status),[200,200]); await handler(request(update(4,'hello'))); assert.equal(count,1)
})
test('unknown text gets a polite fallback', async () => {
 const calls=[]; const handler=createWebhookHandler(settings,async(method,body)=>calls.push({method,body}))
 await handler(request(update(5,'What is the price?')))
 assert.equal(calls.length,1); assert.match(calls[0].body.text,/оберіть розділ/i)
})
test('failed delivery can be retried and Telegram failures are not swallowed', async () => {
 let calls=0; const handler=createWebhookHandler(settings,async()=>{if(++calls===1) throw Error()})
 assert.equal((await handler(request(update(6,'hello')))).status,502); assert.equal((await handler(request(update(6,'hello')))).status,200)
 const call=createTelegramCall('secret',async()=>new Response(JSON.stringify({ok:false}),{status:200})); await assert.rejects(call('sendMessage',{}))
})
