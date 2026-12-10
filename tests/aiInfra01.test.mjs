import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHandler } from '../supabase/functions/analyze-estimate/core.ts'
const projectId='11111111-1111-4111-8111-111111111111'
const row=(id, description, material) => ({id,stableId:`row:${id}`,description,quantity:'2',unit:'ks',rate:'100',purchaser:'',...(material === undefined ? {} : {costs:{materials:material}})})
const document={version:1,contractPrice:'500',rows:{work:[{...row(1,'Section'),kind:'section'},row(2,'Work A','20'),row(3,'Work B')],labor:[],materials:[],transport:[],other:[]}}
const analysis={conclusion:'ok',incomplete:[{message:'material missing',rowIds:['r2']}],duplicates:[],financialRisks:[],recommendations:[]}
const request=(body={projectId,locale:'ua'}, token='valid')=>new Request('http://localhost/',{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:JSON.stringify(body)})
const base=()=>({authenticate:async t=>t==='valid'?'owner':null,read:async()=>({revision:1,document}),generate:async()=>analysis,limit:async()=>({allowed:true,retryAfter:0})})
test('authentication and ownership are enforced before provider call',async()=>{ let calls=0;const d=base();d.read=async()=>null;d.generate=async()=>{calls++;return analysis};const h=createHandler(d);assert.equal((await h(request({},'bad'))).status,401);assert.equal((await h(request())).status,404);assert.equal(calls,0) })
test('validates request and rejects extra or oversized data',async()=>{const h=createHandler(base());assert.equal((await h(request({projectId,locale:'ua',extra:'x'}))).status,400);assert.equal((await h(request({projectId,locale:'ua',extra:'x'.repeat(2000)}))).status,413);assert.equal((await h(request({projectId:'bad',locale:'ua'}))).status,400)})
test('sends only allowlisted context with canonical totals and unknown costs',async()=>{const d=base();let context;d.generate=async c=>(context=c,analysis);const response=await createHandler(d)(request());assert.equal(response.status,200);assert.deepEqual((await response.json()).analysis,{...analysis,incomplete:[{message:'material missing',rowIds:['row:3']}]});assert.deepEqual(context.rows.map(r=>[r.id,r.materialCostHalere,r.totalHalere]),[['r1','2000','20000'],['r2',null,'20000']]);assert.equal(context.financials.workTotalHalere,'40000');assert.equal(context.financials.forecastCostHalere,null);assert.equal(context.rows[0].sectionId,'s1');assert.equal(context.rows[0].workId,'w1');assert.doesNotMatch(JSON.stringify(context),/Section|Work A/);assert.equal('source' in context,false)})
test('rejects invalid references and malformed provider result',async()=>{const d=base();d.generate=async()=>({...analysis,recommendations:[{message:'wrong',rowIds:['foreign']}]});assert.equal((await createHandler(d)(request())).status,502);d.generate=async()=>({foo:1});assert.equal((await createHandler(d)(request())).status,502)})
test('handles rate limit, provider failure, timeout, and minimized text',async()=>{const d=base();d.limit=async()=>({allowed:false,retryAfter:42});assert.equal((await createHandler(d)(request())).status,429);d.limit=async()=>({allowed:true,retryAfter:0});d.generate=async()=>{throw Error('secret')};const fail=await createHandler(d)(request());assert.equal(fail.status,502);assert.doesNotMatch(await fail.text(),/secret/);d.timeoutMs=5;d.generate=async(_c,signal)=>await new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('abort'))));assert.equal((await createHandler(d)(request())).status,504);let received;d.read=async()=>({revision:1,document:{...document,rows:{...document.rows,work:[row(2,'email test@example.com')]}}});d.generate=async c=>(received=c,{...analysis,incomplete:[]});assert.equal((await createHandler(d)(request())).status,200);assert.doesNotMatch(JSON.stringify(received),/test@example.com/)})
test('provider payload excludes free text, identifiers and invalid fields while preserving exact matches', async () => {
 const d=base(); let received
 const a={...row(2,'John Doe 123 Test Street','email@test.example'),quantity:'+420 111 222 333',unit:'John Doe'}
 const b={...row(3,'  john   doe 123 test street  '),category:'Personal address Praha'}
 d.read=async()=>({revision:1,document:{...document,rows:{...document.rows,work:[a,b]}}})
 d.generate=async c=>(received=c,{...analysis,incomplete:[]})
 assert.equal((await createHandler(d)(request())).status,200)
 const payload=JSON.stringify(received)
 for (const secret of ['John','Doe','Praha','email@test.example','420','row:2','row:3']) assert.equal(payload.includes(secret),false,secret)
 assert.equal(received.rows[0].quantityHundredths,null); assert.equal(received.rows[0].unit,'other'); assert.equal(received.rows[0].materialCostHalere,null)
 assert.equal(received.rows[0].workId,received.rows[1].workId)
})

test('limiter fails closed without calling provider', async () => { const d=base(); let calls=0; d.generate=async()=>{ calls++; return analysis }; d.limit=async()=>{throw Error('offline')}; let r=await createHandler(d)(request()); assert.equal(r.status,503); assert.equal((await r.json()).error,'rate_limiter_unavailable'); d.limit=async()=>({allowed:'yes',retryAfter:0}); r=await createHandler(d)(request()); assert.equal(r.status,503); assert.equal(calls,0) })
test('rate limit returns 429 with exact retry time', async () => { const d=base(); let calls=0; d.limit=async()=>({allowed:false,retryAfter:42}); d.generate=async()=>{calls++;return analysis};const response=await createHandler(d)(request());assert.equal(response.status,429);assert.equal(response.headers.get('Retry-After'),'42');assert.equal(calls,0) })

test('unit presence distinguishes unlisted units from empty fields without exposing text', async () => {
 const d=base(); let context
 const rows=[{...row(2,'First'),unit:'рейси'}, {...row(3,'Second'),unit:'  '}, {...row(4,'Third'),unit:'ks'}]
 d.read=async()=>({revision:1,document:{...document,rows:{...document.rows,work:rows}}})
 d.generate=async value=>(context=value,{...analysis,incomplete:[]})
 assert.equal((await createHandler(d)(request())).status,200)
 assert.deepEqual(context.rows.map(r=>[r.hasUnit,r.unit]),[[true,'other'],[false,null],[true,'ks']])
 assert.equal(JSON.stringify(context).includes('рейси'),false)
})

test('technical markers are never exposed, without losing the exact row binding', async () => {
 for (const locale of ['ua','cz']) {
  const d=base(); let calls=0
  d.generate=async()=> ++calls===1 ? {...analysis,conclusion:'contractPriceHalere та workId', recommendations:[{message:'r2 s5 unit = null',rowIds:['r2']}]} : {...analysis,conclusion:locale==='ua'?'Перевірте дані кошторису.':'Zkontrolujte údaje rozpočtu.',recommendations:[{message:locale==='ua'?'Уточніть витрати.':'Upřesněte náklady.',rowIds:['r2']}]}
  const response=await createHandler(d)(request({projectId,locale})); assert.equal(response.status,200);assert.equal(calls,2)
  const result=await response.json();assert.deepEqual(result.analysis.recommendations[0].rowIds,['row:3']);assert.doesNotMatch(JSON.stringify(result.analysis),/contractPriceHalere|workId|r2|s5|unit\s*=\s*null/)
 }
})
test('persistent technical text fails closed instead of hiding the finding', async () => {
 const d=base();let calls=0;d.generate=async()=>{calls++;return {...analysis,incomplete:[{message:'r2: unit = null',rowIds:['r2']}]}}
 const response=await createHandler(d)(request());assert.equal(response.status,502);assert.equal((await response.json()).error,'invalid_provider_response');assert.equal(calls,2)
})

test('grounded analysis identifies only exact normalized duplicates and verified missing facts', async () => {
 const {makeContext,groundAnalysis}=await import('../supabase/functions/analyze-estimate/core.ts')
 for (const locale of ['ua','cz']) {
  const a={...row(1,'  Робота  A '),unit:'рейси'},b={...row(2,'робота a'),unit:'рейси'},c={...row(3,'Робота B'),unit:'рейси'},d={...row(4,'Робота C'),unit:'',rate:''}
  const ctx=makeContext({...document,rows:{...document.rows,work:[a,b,c,d]}},1,locale)
  const result=groundAnalysis(ctx,{checks:[{kind:'unit_missing',rowId:'r4'},{kind:'price_missing',rowId:'r4'}]})
  assert.deepEqual(result.duplicates.map(x=>x.rowIds),[['r1','r2']]);assert.equal(result.incomplete.length,2)
  assert.equal(result.incomplete.some(x=>x.rowIds.includes('r1')),false)
  assert.equal(result.recommendations.length,0)
  assert.doesNotMatch(JSON.stringify(ctx),/Робота|рейси/)
  assert.throws(()=>groundAnalysis(ctx,{checks:[{kind:'unit_missing',rowId:'r1'}]}))
  assert.throws(()=>groundAnalysis(ctx,{checks:[{kind:'duplicate',rowId:'r3'}]}))
  assert.throws(()=>groundAnalysis(ctx,{checks:[{kind:'material_missing',rowId:'r1'}]}))
  assert.throws(()=>groundAnalysis(ctx,{checks:[{kind:'unit_missing',rowId:'r4'},{kind:'unit_missing',rowId:'r4'}]}))
 }
})

test('grounded duplicate findings retain saved row identities through handler', async () => {
 const {groundAnalysis}=await import('../supabase/functions/analyze-estimate/core.ts')
 const d=base();d.read=async()=>({revision:1,document:{...document,rows:{...document.rows,work:[row(4,'Same'),row(5,'  SAME '),row(6,'Different')]}}})
 d.generate=async context=>groundAnalysis(context,{checks:[]})
 const response=await createHandler(d)(request());assert.equal(response.status,200)
 const result=await response.json();assert.deepEqual(result.analysis.duplicates.map(x=>x.rowIds),[['row:4','row:5']]);assert.equal(result.analysis.incomplete.length,0);assert.equal(result.analysis.recommendations.length,0)
})

 test('server completes omitted confirmed checks without treating missing materials as an error', async () => {
 const {makeContext,groundAnalysis}=await import('../supabase/functions/analyze-estimate/core.ts')
 const ctx=makeContext({...document,rows:{...document.rows,work:[{...row(7,'Work'),quantity:'',unit:'',rate:''}]}},1,'ua')
 const result=groundAnalysis(ctx,{checks:[]});assert.equal(result.incomplete.length,3);assert.equal(result.financialRisks.length,1);assert.equal(result.duplicates.length,0);assert.doesNotMatch(JSON.stringify(result),/матеріал/i)
 })
