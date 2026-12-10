import React from 'react'
import { createRoot } from 'react-dom/client'
import { SpecializationApproval } from '../../src/features/crew/SpecializationApproval'
import '../../src/features/crew/crew.css'

const size = new URLSearchParams(window.location.search).has('many') ? 1001 : 21
const rows = Array.from({ length: size }, (_, i) => ({ code: `work_${i}`, name_cs: `CZ ${i}`, name_uk: `UA ${i}`, source_status: 'draft', status: i === size - 1 ? 'APPROVED' : 'DRAFT' }))
const calls: string[][] = []
let fail = true
Object.assign(window, { testCalls: calls })
const client = {
  from: () => ({ select: () => ({ eq: () => ({ order: () => ({ range: async (from: number, to: number) => { await new Promise(resolve => setTimeout(resolve, 500)); return { data: rows.slice(from, to + 1), error: null } } }) }) }) }),
  rpc: async (_name: string, params: { p_codes: string[] }) => {
    calls.push(params.p_codes)
    await new Promise(resolve => setTimeout(resolve, 500))
    if (fail) { fail = false; return { data: null, error: 'failed' } }
    let count = 0
    for (const row of rows) if (params.p_codes.includes(row.code) && row.status === 'DRAFT') { row.status = 'APPROVED'; count++ }
    return { data: count, error: null }
  },
}
createRoot(document.getElementById('root')!).render(<SpecializationApproval client={client as never} tenantId="test-tenant" language="ua" />)
