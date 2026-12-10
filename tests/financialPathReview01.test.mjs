import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyEstimate, materialCostStatus, materialReviewKey, workCostReviewKey, projectForecast, analysisFinancialSnapshot, margin, normalizeWorkingEstimate, linkedRowCost } from '../src/features/estimates/utils/estimate.ts'
import { makeContext } from '../supabase/functions/analyze-estimate/core.ts'

const work=(id,amount,payer) => ({id,stableId:`work:${id}`,kind:'item',description:`Work ${id}`,unit:'ks',quantity:'1',rate:'100',purchaser:'',costs:{materials:amount,delivery:'0',labor:'0',other:'0'},...(payer ? {materialPayer:payer}: {})})
const cost=(id,amount,payer='')=>({id,stableId:`cost:${id}`,description:`Cost ${id}`,unit:'ks',quantity:'1',rate:amount,purchaser:payer})
function estimate(){const d=emptyEstimate(); d.contractPrice='1000';d.rows.work=[work(1,'100','contractor'),work(2,'200','client')];d.rows.materials=[cost(3,'50','contractor'),cost(4,'25','client')];d.rows.labor=[cost(5,'10')];d.rows.transport=[cost(6,'20')];d.rows.other=[cost(7,'30')];d.costForecast={equipment:'1',subcontracting:'2',overhead:'3',reserve:'4'};d.costReviews=Object.fromEntries(['transport','labor','other'].map(s=>[s,workCostReviewKey(d.rows,s)]));return d}
const view = d => ({snapshot:analysisFinancialSnapshot(d), ai:makeContext(d,1,'ua').financials})
test('saved estimate, summary and Copilot agree on payers, duplicate review and every cost',()=>{
 let d=estimate();let {snapshot,ai}=view(d);assert.equal(materialCostStatus(d.rows).entered,30000n);assert.equal(snapshot.cost,null);assert.equal(ai.forecastCostHalere,null);assert.ok(snapshot.missing.includes('materialsReview'))
 d.materialsReview=materialReviewKey(d.rows); d=normalizeWorkingEstimate(JSON.parse(JSON.stringify(d)));const st=materialCostStatus(d.rows,d.materialsReview);assert.equal(st.total,15000n)
 ;({snapshot,ai}=view(d));assert.equal(snapshot.work,20000n);assert.equal(snapshot.cost,22000n);assert.equal(snapshot.profit,78000n);assert.equal(margin(snapshot.profit,snapshot.contractPrice),'78,00 %');assert.equal(ai.forecastCostHalere,'22000');assert.equal(ai.profitHalere,'78000');assert.equal(ai.margin,'78,00 %')
 d.rows.materials[0].rate='51';({snapshot,ai}=view(d));assert.equal(snapshot.cost,null);assert.ok(snapshot.missing.includes('materialsReview'));assert.equal(ai.profitHalere,null)
})
test('missing or invalid amounts and missing payer remain unknown, explicit zero stays zero',()=>{
 for(const field of ['labor','transport','other']) {const d=estimate();d.materialsReview=materialReviewKey(d.rows);d.rows[field][0].rate='';const {snapshot,ai}=view(d);assert.equal(snapshot.cost,null);assert.ok(snapshot.missing.includes(field));assert.equal(ai.forecastCostHalere,null)}
 for(const change of [d=>{delete d.rows.work[0].materialPayer},d=>{d.rows.work[0].costs.materials=''},d=>{d.rows.materials[0].purchaser=''},d=>{d.costForecast.reserve=''}]) {const d=estimate();change(d);d.materialsReview=materialReviewKey(d.rows);const {snapshot,ai}=view(d);assert.equal(snapshot.cost,null);assert.equal(snapshot.profit,null);assert.equal(ai.forecastCostHalere,null)}
 const d=estimate();d.contractPrice='0';d.rows.work.forEach(r=>{r.costs.materials='0'});d.rows.materials.forEach(r=>{r.rate='0'});for(const section of ['labor','transport','other']) d.rows[section][0].rate='0';for(const key of Object.keys(d.costForecast))d.costForecast[key]='0';d.materialsReview=materialReviewKey(d.rows);d.costReviews=Object.fromEntries(['transport','labor','other'].map(s=>[s,workCostReviewKey(d.rows,s)]))
 const {snapshot,ai}=view(d);assert.equal(projectForecast(d.rows,d.costForecast,d.materialsReview,d.costReviews),0n);assert.equal(snapshot.cost,0n);assert.equal(snapshot.profit,0n);assert.equal(ai.forecastCostHalere,'0');assert.equal(ai.profitHalere,'0');assert.equal(ai.margin,null);assert.equal(margin(0n,0n),null)
})

test('work-row cost excludes client-paid materials and requires a known payer',()=>{
 const row=work(1,'200','client'); row.costs={materials:'200',delivery:'10',labor:'20',other:'30'}
 assert.equal(linkedRowCost(row),6000n); row.materialPayer='contractor'; assert.equal(linkedRowCost(row),26000n); delete row.materialPayer; assert.equal(linkedRowCost(row),null); row.materialPayer='client'; row.costs.materials=''; assert.equal(linkedRowCost(row),null)
})
