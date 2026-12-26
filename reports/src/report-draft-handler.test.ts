/** @jest-environment node */
import { createReportDraftHandler, type ReportDraftInput } from './report-draft-handler'

const validInput = (): Record<string, unknown> => ({
  external_event_id: 'manual:pr-42', title: 'Booking address selection improved',
  summary: 'Customers can choose a saved address or look up a new one while booking.',
  why_it_matters: 'This reduces repeated typing and helps bookings start with the right location.',
  category: 'Customer Experience', status: 'completed', completed_at: '2026-12-20',
  source_repository: 'ayyaz10/stm-motors', source_reference: 'PR #42',
})

function request(body: unknown, token = 'shared-secret') {
  return new Request('https://reports.example.test/ingest', {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
}

describe('report draft ingestion', () => {
  test('requires the server-to-server credential before parsing a request', async () => {
    const ingest = jest.fn()
    const handler = createReportDraftHandler({ ingestSecret: 'shared-secret', allowedRepository: 'ayyaz10/stm-motors', ingest })
    const response = await handler(request(validInput(), 'wrong'))
    expect(response.status).toBe(401)
    expect(ingest).not.toHaveBeenCalled()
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
