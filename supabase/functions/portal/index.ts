import { createClient } from 'npm:@supabase/supabase-js@2.119.0'
import { createPortalHandler } from './core.ts'

/* Public: customers and workers have no account. Access = link token + last 4 phone digits → session (checked in SQL). */
const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } })

Deno.serve(createPortalHandler(async (fn, args) => {
  const { data, error } = await db.rpc(fn, args)
  if (error) throw new Error(fn)
  return data
}))
