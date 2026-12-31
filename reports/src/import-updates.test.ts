import { importExample, validateImportJson } from './import-updates'

const validUpdate = {
  title: 'Service pricing', summary: 'Pricing is becoming more consistent.', why_it_matters: 'Customers can understand costs more easily.',
  category: 'Platform Improvements', status: 'next',
}

describe('Reports JSON import validation', () => {
  test('accepts supported required fields and applies safe defaults', () => {
    const result = validateImportJson(JSON.stringify({ updates: [validUpdate] }))

    expect(result.issues).toEqual([])
    expect(result.inputCount).toBe(1)
    expect(result.updates[0]).toMatchObject({ source: 'Manual', featured: false, highlight: false, date_visibility: 'inherit', time_visibility: 'inherit', deployment_status: 'local' })
  })

  test.each(['local', 'in_development', 'ready_for_deployment', 'deployed', 'live_verified'] as const)(
    'accepts deployment_status %s', deployment_status => {
      const result = validateImportJson(JSON.stringify({ updates: [{ ...validUpdate, deployment_status }] }))
      expect(result.issues).toEqual([])
      expect(result.updates[0].deployment_status).toBe(deployment_status)
    },
  )

  test.each(['unknown', '', 42, null, false] as const)('rejects invalid deployment_status %p', deployment_status => {
    const result = validateImportJson(JSON.stringify({ updates: [{ ...validUpdate, deployment_status }] }))
    expect(result.issues.map(issue => issue.message).join(' ')).toMatch(/Deployment status must be local/)
    expect(result.updates).toEqual([])
  })

  test('reports malformed JSON, wrong root shape, and missing update list', () => {
    expect(validateImportJson('{').issues[0].message).toMatch(/JSON format/)
    expect(validateImportJson('[]').issues[0].message).toMatch(/object/)
    expect(validateImportJson('{}').issues[0].message).toMatch(/updates list/)
  })

  test('identifies required fields and unsupported status and category by update number', () => {
    const result = validateImportJson(JSON.stringify({ updates: [validUpdate, { ...validUpdate, title: '', category: 'Other', status: 'active' }] }))

    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ update: 2, message: 'title is required.' }),
      expect.objectContaining({ update: 2, message: 'Category “Other” is not recognised.' }),
      expect.objectContaining({ update: 2, message: 'Status “active” is not recognised.' }),
    ]))
  })

  test('rejects impossible dates, malformed times, non-booleans, and excessive text', () => {
    const result = validateImportJson(JSON.stringify({ updates: [{
      ...validUpdate, completed_date: '2026-02-30', completed_time: '25:61', highlight: 'yes', notes: 'x'.repeat(2001),
    }] }))

    expect(result.issues.map(issue => issue.message).join(' ')).toMatch(/real date/)
    expect(result.issues.map(issue => issue.message).join(' ')).toMatch(/valid time/)
    expect(result.issues.map(issue => issue.message).join(' ')).toMatch(/highlight must be true or false/)
    expect(result.issues.map(issue => issue.message).join(' ')).toMatch(/2000 characters/)
  })

  test('requires completion fields to belong to completed updates', () => {
    const result = validateImportJson(JSON.stringify({ updates: [{ ...validUpdate, completed_date: '2026-12-01' }] }))
    expect(result.issues.map(issue => issue.message)).toContain('Completion date and time can only be added to a completed update.')
  })

  test('rejects unsupported visibility, duplicate event IDs, and Test event IDs', () => {
    const entry = { ...validUpdate, external_event_id: 'event-123', date_visibility: 'sometimes' }
    const result = validateImportJson(JSON.stringify({ updates: [entry, { ...entry }, { ...validUpdate, external_event_id: 'reports-test-123' }] }))

    expect(result.issues.map(issue => issue.message).join(' ')).toMatch(/date visibility must be/)
    expect(result.issues.map(issue => issue.message).join(' ')).toMatch(/appears more than once/)
    expect(result.issues.map(issue => issue.message).join(' ')).toMatch(/Test event IDs cannot be imported/)
  })

  test('rejects private database fields and oversized batches', () => {
    expect(validateImportJson(JSON.stringify({ owner_id: 'not-accepted', updates: [validUpdate] })).issues[0].message).toMatch(/top level/)
    expect(validateImportJson(JSON.stringify({ updates: Array.from({ length: 101 }, () => validUpdate) })).issues[0].message).toMatch(/up to 100/)
  })

  test('provides the one-click example in the accepted format', () => {
    expect(JSON.parse(importExample)).toMatchObject({ updates: [expect.objectContaining({ category: 'Platform Improvements', status: 'next', deployment_status: 'local' })] })
  })
})
