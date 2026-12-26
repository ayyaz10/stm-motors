export type ReportDraftInput = {
  external_event_id: string
  title: string
  summary: string
  why_it_matters: string
  category: string
  status: 'completed' | 'in_progress' | 'next' | 'waiting'
  completed_at: string | null
  source_repository: string
  source_reference: string
}

const categories = new Set(['Customer Experience', 'Security & Reliability', 'Staff Operations', 'Mechanic Operations', 'Monitoring', 'Platform Improvements', 'Payments'])
const statuses = new Set(['completed', 'in_progress', 'next', 'waiting'])
const fields = new Set(['external_event_id', 'title', 'summary', 'why_it_matters', 'category', 'status', 'completed_at', 'source_repository', 'source_reference'])
const forbiddenCopy = /\b(?:sql|rls|rpc|migration|service.role|jwt|edge function|security finding|test count|supabase|github actions)\b|\b(?:SEC|RLS)-\d+\b/i

export function validateReportDraft(value: unknown, allowedRepository: string): ReportDraftInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const body = value as Record<string, unknown>
  if (Object.keys(body).some(key => !fields.has(key)) || Object.keys(body).length !== fields.size) return null
  if (typeof body.external_event_id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{2,119}$/.test(body.external_event_id)) return null
  if (typeof body.source_repository !== 'string' || body.source_repository !== allowedRepository) return null
  if (typeof body.source_reference !== 'string' || body.source_reference.length < 1 || body.source_reference.length > 180 || /[\r\n]/.test(body.source_reference)) return null
  if (typeof body.title !== 'string' || body.title.trim().length < 3 || body.title.trim().length > 140 || forbiddenCopy.test(body.title)) return null
  for (const key of ['summary', 'why_it_matters'] as const) {
    const entry = body[key]
    if (typeof entry !== 'string' || entry.trim().length < 8 || entry.trim().length > 500 || forbiddenCopy.test(entry)) return null
  }
  if (typeof body.category !== 'string' || !categories.has(body.category)) return null
  if (typeof body.status !== 'string' || !statuses.has(body.status)) return null
  let completedAt: string | null = null
  if (body.status === 'completed') {
    if (typeof body.completed_at !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.completed_at) || Number.isNaN(Date.parse(`${body.completed_at}T00:00:00Z`)) || new Date(`${body.completed_at}T00:00:00Z`).toISOString().slice(0, 10) !== body.completed_at) return null
    completedAt = body.completed_at
  } else if (body.completed_at !== null) return null
  return { external_event_id: body.external_event_id, title: body.title.trim(), summary: (body.summary as string).trim(), why_it_matters: (body.why_it_matters as string).trim(), category: body.category, status: body.status as ReportDraftInput['status'], completed_at: completedAt, source_repository: body.source_repository, source_reference: body.source_reference }
}

export function createReportDraftHandler(options: {
  ingestSecret: string
  allowedRepository: string
  ingest: (input: ReportDraftInput) => Promise<'created' | 'updated' | 'protected'>
}) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: { Allow: 'POST' } })
    if (!options.ingestSecret || request.headers.get('authorization') !== `Bearer ${options.ingestSecret}`) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    if (!options.allowedRepository) return Response.json({ error: 'Ingest is not configured' }, { status: 503 })
    if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return Response.json({ error: 'Expected JSON' }, { status: 415 })
    const declaredLength = Number(request.headers.get('content-length') ?? 0)
    if (declaredLength > 8192) return Response.json({ error: 'Request too large' }, { status: 413 })
    let body: unknown
    try {
      const raw = await request.text()
      if (raw.length > 8192) return Response.json({ error: 'Request too large' }, { status: 413 })
      body = JSON.parse(raw)
    } catch { return Response.json({ error: 'Invalid JSON' }, { status: 400 }) }
    const input = validateReportDraft(body, options.allowedRepository)
    if (!input) return Response.json({ error: 'Invalid report update' }, { status: 400 })
    try {
      const result = await options.ingest(input)
      if (result === 'protected') return Response.json({ error: 'This event is already approved or published' }, { status: 409 })
      return Response.json({ status: result, workflow_state: 'pending_approval' }, { status: result === 'created' ? 201 : 200 })
    } catch { return Response.json({ error: 'Draft could not be saved' }, { status: 503 }) }
  }
}
