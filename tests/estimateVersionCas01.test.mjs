import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

test('estimate reads bind a stable lifecycle version and save sends it', async () => {
 const server=await createServer({configFile:false,envDir:false,server:{middlewareMode:true,hmr:false,ws:false},appType:'custom'})
 try {
  const {readWorkingEstimate,saveWorkingEstimate}=await server.ssrLoadModule('/src/features/estimates/services/estimate.ts')
  const {emptyEstimate}=await server.ssrLoadModule('/src/features/estimates/utils/estimate.ts')
  let version=1, savedArgs, reads=0, flip=false
  const client={from(table){ const chain={select(){return chain},eq(){return chain},async maybeSingle(){ if(table==='projects'){reads++; return {data:{estimate_version:flip && reads===2?2:version},error:null}} if(table==='project_source_imports')return {data:null,error:null};return {data:{revision:1,document:emptyEstimate()},error:null} }}; return chain },async rpc(name,args){assert.equal(name,'save_project_working_estimate');savedArgs=args;return {data:[{revision:2}],error:null}}}
  const loaded=await readWorkingEstimate(client,'tenant','project');assert.equal(loaded.estimateVersion,1)
  assert.equal(await saveWorkingEstimate(client,'tenant','project',loaded.revision,loaded.document,loaded.estimateVersion),2)
  assert.equal(savedArgs.p_expected_version,1)
  // One race between the two version reads is retried once and succeeds with the settled version.
  flip=true;reads=0;version=1;const retried=await readWorkingEstimate(client,'tenant','project');assert.equal(reads,4);assert.equal(retried.estimateVersion,1)
  // A version that keeps moving still fails with 40001.
  flip=false;let n=0;client.from=(table)=>{const chain={select(){return chain},eq(){return chain},async maybeSingle(){ if(table==='projects')return {data:{estimate_version:++n},error:null}; if(table==='project_source_imports')return {data:null,error:null};return {data:{revision:1,document:emptyEstimate()},error:null} }};return chain}
  await assert.rejects(readWorkingEstimate(client,'tenant','project'),e=>e.code==='40001')
 } finally { await server.close() }
})
