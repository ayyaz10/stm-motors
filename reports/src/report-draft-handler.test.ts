/** @jest-environment node */
import { createReportDraftHandler, type ReportDraftInput } from './report-draft-handler'

const validInput = (): Record<string, unknown> => ({
  external_event_id: 'manual:pr-42', title: 'Booking address selection improved',
  summary: 'Customers can choose a saved address or look up a new one while booking.',
  why_it_matters: 'This reduces repeated typing and helps bookings start with the right location.',
  category: 'Customer Experience', status: 'completed', completed_at: '2026-12-20',
  source_repository: 'ayyaz10/stm-motors', source_reference: 'PR #42',
})

function request(body: unknown, secret: string | null = 'shared-secret') {
  const headers = new Headers({ 'content-type': 'application/json' })
  if (secret !== null) headers.set('x-reports-ingest-secret', secret)
  return new Request('https://reports.example.test/ingest', {
    method: 'POST', headers, body: JSON.stringify(body),
  })
}

describe('report draft ingestion', () => {
  test('accepts the exact dedicated ingest header secret', async () => {
    const ingest = jest.fn(async () => 'created' as const)
    const handler = createReportDraftHandler({ ingestSecret: 'shared-secret', allowedRepository: 'ayyaz10/stm-motors', ingest })
    const response = await handler(request(validInput()))
    expect(response.status).toBe(201)
    expect(ingest).toHaveBeenCalledTimes(1)
  })

  test('rejects a wrong secret before parsing a request', async () => {
    const ingest = jest.fn()
    const handler = createReportDraftHandler({ ingestSecret: 'shared-secret', allowedRepository: 'ayyaz10/stm-motors', ingest })
    const response = await handler(request(validInput(), 'wrong'))
    expect(response.status).toBe(401)
    expect(ingest).not.toHaveBeenCalled()
  })

  test('rejects a missing secret before parsing a request', async () => {
    const ingest = jest.fn()
    const handler = createReportDraftHandler({ ingestSecret: '', allowedRepository: 'ayyaz10/stm-motors', ingest })
    const response = await handler(request(validInput()))
    expect(response.status).toBe(401)
    expect(ingest).not.toHaveBeenCalled()
  })

  test('keeps public anonymous requests denied when no custom header is sent', async () => {
    const ingest = jest.fn()
    const handler = createReportDraftHandler({ ingestSecret: 'shared-secret', allowedRepository: 'ayyaz10/stm-motors', ingest })
    const response = await handler(request(validInput(), null))
    expect(response.status).toBe(401)
    expect(ingest).not.toHaveBeenCalled()
  })

  test('returns 503 when the allowed source repository is not configured', async () => {
    const ingest = jest.fn()
    const handler = createReportDraftHandler({ ingestSecret: 'shared-secret', allowedRepository: '', ingest })
    const response = await handler(request(validInput()))
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: 'Ingest is not configured' })
    expect(ingest).not.toHaveBeenCalled()
  })

  test('does not log an incoming secret', async () => {
    const secret = 'do-not-log-this-secret'
    const logSpies = [
      jest.spyOn(console, 'log').mockImplementation(() => {}),
      jest.spyOn(console, 'info').mockImplementation(() => {}),
      jest.spyOn(console, 'warn').mockImplementation(() => {}),
      jest.spyOn(console, 'error').mockImplementation(() => {}),
    ]
    try {
      const handler = createReportDraftHandler({ ingestSecret: 'shared-secret', allowedRepository: 'ayyaz10/stm-motors', ingest: jest.fn() })
      await handler(request(validInput(), secret))
      for (const spy of logSpies) expect(spy).not.toHaveBeenCalled()
    } finally {
      for (const spy of logSpies) spy.mockRestore()
    }
  })

  test('rejects unexpected fields, unsupported statuses and technical management wording', async () => {
    const handler = createReportDraftHandler({ ingestSecret: 'shared-secret', allowedRepository: 'ayyaz10/stm-motors', ingest: jest.fn() })
    expect((await handler(request({ ...validInput(), internal_notes: 'not allowed' }))).status).toBe(400)
    expect((await handler(request({ ...validInput(), summary: 'The migration changed RLS rules for the update workflow.' }))).status).toBe(400)
    expect((await handler(request({ ...validInput(), status: 'shipped' }))).status).toBe(400)
    expect((await handler(request({ ...validInput(), title: 'SQL update' }))).status).toBe(400)
    expect((await handler(request({ ...validInput(), source_repository: 'someone/else' }))).status).toBe(400)
    expect((await handler(request({ ...validInput(), completed_at: '2026-02-31' }))).status).toBe(400)
  })

  test('accepts a waiting update and returns only its pending review state', async () => {
    const saved: ReportDraftInput[] = []
    const handler = createReportDraftHandler({ ingestSecret: 'shared-secret', allowedRepository: 'ayyaz10/stm-motors', ingest: async input => { saved.push(input); return 'created' } })
    const response = await handler(request({ ...validInput(), status: 'waiting', completed_at: null }))
    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ status: 'created', workflow_state: 'pending_approval' })
    expect(saved[0]).toMatchObject({ status: 'waiting', completed_at: null, source_reference: 'PR #42' })
    expect(saved[0]).not.toHaveProperty('internal_notes')
  })

  test('distinguishes idempotent updates from already approved content', async () => {
    const outcomes: Array<'created'|'updated'|'protected'> = ['created', 'updated', 'protected']
    const handler = createReportDraftHandler({ ingestSecret: 'shared-secret', allowedRepository: 'ayyaz10/stm-motors', ingest: async () => outcomes.shift()! })
    expect((await handler(request(validInput()))).status).toBe(201)
    expect((await handler(request(validInput()))).status).toBe(200)
    expect((await handler(request(validInput()))).status).toBe(409)
  })
})
