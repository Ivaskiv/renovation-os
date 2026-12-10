import { createClient } from '@supabase/supabase-js'

const authEnv = (import.meta as ImportMeta & { env: Record<string, string | undefined> }).env
const authUrl = authEnv.VITE_SUPABASE_URL || ''
const authKey = authEnv.VITE_SUPABASE_PUBLISHABLE_KEY || ''
export let authClient: ReturnType<typeof createClient> | null = null
try {
  if (new URL(authUrl).protocol === 'https:' && authKey.startsWith('sb_publishable_')) authClient = createClient(authUrl, authKey)
} catch { /* Configuration is unavailable. */ }

