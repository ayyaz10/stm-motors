import { createClient } from 'npm:@supabase/supabase-js@2'
import { createReportDraftHandler } from './handler.ts'

const url = Deno.env.get('SUPABASE_URL') ?? ''
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const ingestSecret = Deno.env.get('STM_REPORTS_INGEST_SECRET') ?? ''
const allowedRepository = Deno.env.get('REPORTS_ALLOWED_SOURCE_REPOSITORY') ?? ''

const db = createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })
const handler = createReportDraftHandler({
  ingestSecret,
  allowedRepository,
  ingest: async input => {
    const { data, error } = await db.rpc('ingest_reporting_draft', { payload: input })
    if (error) throw error
    return data.status as 'created' | 'updated' | 'protected'
  },
})

Deno.serve(handler)
