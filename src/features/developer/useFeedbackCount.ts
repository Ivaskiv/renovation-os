/* FEEDBACK-NOTIFY: unread «Відгуки» for the developer badge. The server answers 0 for anyone who is not a platform admin,
   so every owner app may ask. Re-asks every minute, when the window gets focus, and when the list marks one as done. */
import { useEffect, useState } from 'react'
import type { createClient } from '@supabase/supabase-js'

export const FEEDBACK_CHANGED = 'ros-feedback-changed'
export function useFeedbackCount(client: ReturnType<typeof createClient>, enabled = true): number {
  const [count, setCount] = useState(0)
  useEffect(() => {
    if (!enabled) return
    let live = true
    const ask = async () => {
      try {
        const { data, error } = await client.rpc.bind(client)('app_feedback_new_count' as never)
        if (live && !error) setCount(typeof data === 'number' ? data : 0)
      } catch { /* offline: keep the last number */ }
    }
    void ask()
    const t = window.setInterval(() => void ask(), 60000)
    const again = () => void ask()
    window.addEventListener('focus', again); window.addEventListener(FEEDBACK_CHANGED, again)
    return () => { live = false; window.clearInterval(t); window.removeEventListener('focus', again); window.removeEventListener(FEEDBACK_CHANGED, again) }
  }, [client, enabled])
  return count
}
