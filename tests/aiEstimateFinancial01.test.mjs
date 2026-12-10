import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analysisFinancialSnapshot, emptyEstimate, materialReviewKey, workCostReviewKey } from '../src/features/estimates/utils/estimate.ts'
const row = (id, rate, purchaser='') => ({ id, description:'Test', quantity:'2', unit:'ks', rate, purchaser })
test('budget difference is separate from profit and unknown costs stay unknown', () => {
 const doc=emptyEstimate(); doc.rows.work=[row(1,'100')]
 let s=analysisFinancialSnapshot(doc,{amount:'1000',currency:'CZK'})
 assert.equal(s.work,20000n); assert.equal(s.budget,100000n); assert.equal(s.difference,80000n); assert.equal(s.profit,null)
 assert.ok(s.missing.includes('contractPrice')); assert.ok(s.missing.includes('materials')); assert.ok(s.missing.includes('reserve'))
 assert.equal(analysisFinancialSnapshot(doc,{amount:'1000',currency:'EUR'}).difference,null)
 assert.equal(analysisFinancialSnapshot(doc,null).budget,null)
 doc.rows.work[0].rate='';s=analysisFinancialSnapshot(doc,{amount:'1000',currency:'CZK'});assert.equal(s.work,null);assert.equal(s.difference,null)
})
test('profit only uses confirmed contract and complete forecast', () => {
 const doc=emptyEstimate();doc.contractPrice='1000';doc.rows.work=[{...row(1,'100'),costs:{materials:'0',delivery:'0',labor:'0',other:'0'},materialPayer:'contractor'}]
 doc.rows.materials=[row(2,'10','contractor')];doc.rows.labor=[row(3,'10')];doc.rows.transport=[row(4,'10')];doc.rows.other=[row(5,'10')]
 doc.materialsReview=materialReviewKey(doc.rows)
 doc.costReviews=Object.fromEntries(['transport','labor','other'].map(s=>[s,workCostReviewKey(doc.rows,s)]))
 doc.costForecast={equipment:'0',subcontracting:'0',overhead:'0',reserve:'0'}
 const s=analysisFinancialSnapshot(doc,{amount:'100',currency:'CZK'})
 assert.equal(s.difference,-10000n);assert.equal(s.profit,94000n);assert.deepEqual(s.missing,[])
 doc.costForecast.reserve='';assert.equal(analysisFinancialSnapshot(doc).profit,null)
})

test('unconfirmed material review does not conceal missing material amounts', () => {
 const doc=emptyEstimate();doc.contractPrice='1000';doc.rows.work=[row(1,'100')];doc.rows.materials=[row(2,'10','contractor')]
 const s=analysisFinancialSnapshot(doc);assert.equal(s.profit,null);assert.ok(s.missing.includes('materials'));assert.ok(s.missing.includes('materialsReview'))
})
