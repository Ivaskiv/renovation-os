import { useEffect, useMemo, useState } from 'react'
import { ownerTermsMap, type DnaTerm } from '../../domain/i18n/dna'
import { dnaChanged, readDnaTerms, type DnaClient } from './service'

export function useDnaTerms(client: DnaClient, tenantId: string) {
  const [snapshot, setSnapshot] = useState<{ tenantId: string; rows: DnaTerm[] }>({ tenantId, rows: [] })
  useEffect(() => {
    let live = true, request = 0
    const load = () => {
      const current = ++request
      void readDnaTerms(client, tenantId).then(rows => {
        if (live && current === request) setSnapshot({ tenantId, rows })
      }).catch(() => { if (live && current === request) setSnapshot({ tenantId, rows: [] }) })
    }
    load()
    window.addEventListener(dnaChanged, load)
    return () => { live = false; window.removeEventListener(dnaChanged, load) }
  }, [client, tenantId])
  return useMemo(() => ownerTermsMap(snapshot.tenantId === tenantId ? snapshot.rows : []), [snapshot, tenantId])
}
