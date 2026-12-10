import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

test('example expenses preserve user rows and work-linked cost identities', async () => {
 const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom'})
 try { const {populateExampleCosts}=await server.ssrLoadModule('/src/features/estimates/fixtures/testEstimateOwner03.ts');const {forecastCost,projectForecast}=await server.ssrLoadModule('/src/features/estimates/utils/estimate.ts');let id=10
  const original={id:1,stableId:'original',description:'work',quantity:'1',unit:'m',rate:'20',purchaser:''}
  const empty={work:[original],materials:[],labor:[],transport:[],other:[]}, populated=populateExampleCosts(empty,'project',()=>id++)
  assert.equal(forecastCost(populated),15000000n);assert.equal(projectForecast(populated,{equipment:'0',subcontracting:'0',overhead:'0',reserve:'0'}),null)
  const modified={...populated,materials:populated.materials.map((row,i)=>i?row:{...row,rate:'7000'})};const again=populateExampleCosts(modified,'project',()=>id++)
  assert.equal(again.materials[0].rate,'7000');assert.equal(again.materials.length,4);assert.equal(again.labor.length,3)
  const legacy={...empty,materials:[{...original,id:3,stableId:'example-cost:project:materials:0',rate:'',description:'legacy'}]};const preserved=populateExampleCosts(legacy,'project',()=>id++);assert.deepEqual(preserved.materials[0],legacy.materials[0]);assert.equal(preserved.materials.length,4)
  const custom={...empty,materials:[{...original,id:2,stableId:'user',purchaser:'client'}],work:[{...original,costs:{labor:'300',materials:'100'}}]};const safe=populateExampleCosts(custom,'project',()=>id++)
  assert.deepEqual(safe.materials,custom.materials);assert.equal(safe.labor.length,0);assert.equal(safe.transport.length,2)
 } finally {await server.close()}
})
