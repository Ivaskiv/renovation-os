/* Owner's feedback: written straight to app_feedback (RLS: only as yourself, only into your company). */
import type { createClient } from '@supabase/supabase-js'
import { pageOf } from '../../domain/feedback'
import type { SendFeedback } from './FeedbackDialog'

declare const __BUILD_COMMIT__: string
declare const __BUILD_ENV__: string
export const buildVersion = () => { try { return `${__BUILD_ENV__} @ ${__BUILD_COMMIT__}`.slice(0, 120) } catch { return '' } }

export function ownerFeedback(client: ReturnType<typeof createClient>, tenantId: string, userId: string): SendFeedback {
  return async f => {
    const { error } = await client.from('app_feedback').insert({ tenant_id: tenantId, user_id: userId, source: 'owner', kind: f.kind, rating: f.rating, body: f.body,
      page: pageOf(typeof location === 'undefined' ? '' : location.hash), version: buildVersion() } as never)
    if (!error) return 'ok'
    return String(error.message ?? '').includes('feedback_limit') ? 'limit' : 'error'
  }
}
