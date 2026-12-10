import { useEffect, useRef, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'
import { verifiedUserId } from '../auth/verifiedUserId'
import { readDeveloperAuthorization, activateDeveloperPlan, readDeveloperSubscription } from './service'
import type { PlanId } from './Plans'

export function useDeveloperPlan(client: ReturnType<typeof createClient>, tenantId: string) {
  const [selectedPlan, setSelectedPlan] = useState<PlanId | null>(null)
  const planEdited = useRef(false)
  const activationLock = useRef(false)
  const [approvedUser, setApprovedUser] = useState<string | null>(null)
  const [activePlan, setActivePlan] = useState<PlanId | null>(null)
  const [activationBusy, setActivationBusy] = useState(false)
  const [activationError, setActivationError] = useState(false)
  const sessionGeneration = useRef(0)
  useEffect(() => {
    let current = true
    const tracker = sessionGeneration
    const generation = ++tracker.current
    void (async () => {
      try {
        const userId = await verifiedUserId(client)
        const approved = await readDeveloperAuthorization(client, tenantId, userId)
        const saved = await readDeveloperSubscription(client, tenantId)
        if (await verifiedUserId(client) !== userId) return
        if (current && generation === sessionGeneration.current) { setApprovedUser(approved ? userId : null); setActivePlan(saved?.plan ?? null); if (saved && !planEdited.current) setSelectedPlan(saved.plan) }
      } catch { if (current && generation === sessionGeneration.current) setActivationError(true) }
    })()
    return () => { current = false; tracker.current++ }
  }, [client, tenantId])

  async function activatePlan() {
    if (!approvedUser || !selectedPlan || activationLock.current) return
    activationLock.current = true; setActivationBusy(true); setActivationError(false)
    const generation = sessionGeneration.current
    try {
      const saved = await activateDeveloperPlan(client, tenantId, selectedPlan, approvedUser)
      if (sessionGeneration.current === generation) { setActivePlan(saved.plan); setSelectedPlan(saved.plan) }
    } catch { if (sessionGeneration.current === generation) setActivationError(true) }
    finally { activationLock.current = false; if (sessionGeneration.current === generation) setActivationBusy(false) }
  }

  function selectPlan(plan: PlanId) { planEdited.current = true; setSelectedPlan(plan) }
  return { selectedPlan, selectPlan, approvedUser, activePlan, activationBusy, activationError, activatePlan }
}
