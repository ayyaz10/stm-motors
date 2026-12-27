import { calculateProgress, formatPublicTimestamp, mapPublishedRows, type PublishedRow } from './report-model'

const row = (overrides: Partial<PublishedRow> = {}): PublishedRow => ({
  id: 'one', title: 'Approved work', summary: 'Clear summary', why_it_matters: null, category: null,
  status: 'completed', featured: null, priority: null, display_order: null, created_at: null, completed_at: null, published_at: null, display_date: null, display_time: null,
  ...overrides,
})

describe('published report projection', () => {
  test('drops the empty left-join row and supplies safe presentation defaults', () => {
    const result = mapPublishedRows([row(), row({ id: null, title: null, summary: null })])
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ category: 'Platform', status: 'completed', featured: false, why_it_matters: '' })
  })

  test('calculates automatic progress only from the published projection', () => {
    const items = mapPublishedRows([row(), row({ id: 'two', title: 'Work underway', status: 'in_progress' })])
    expect(calculateProgress('automatic', null, items)).toBe(50)
    expect(calculateProgress('automatic', null, [])).toBe(0)
  })

  test('uses and bounds the manual progress override', () => {
    expect(calculateProgress('manual', 73, [])).toBe(73)
    expect(calculateProgress('manual', 140, [])).toBe(100)
    expect(calculateProgress('manual', -4, [])).toBe(0)
  })

  test('formats visible dates and times compactly and leaves hidden components absent', () => {
    expect(formatPublicTimestamp('2026-12-26', '14:35:00')).toBe('26 December 2026 · 14:35')
    expect(formatPublicTimestamp('2026-12-26', null)).toBe('26 December 2026')
    expect(formatPublicTimestamp(null, '14:35:00')).toBe('14:35')
    expect(formatPublicTimestamp(null, null)).toBe('')
  })

  test('hidden public timestamp components do not appear in the projected report item', () => {
    const [item] = mapPublishedRows([row({ created_at: null, completed_at: null, published_at: null, display_date: null, display_time: null })])
    expect(item.display_date).toBeNull()
    expect(item.display_time).toBeNull()
    expect(formatPublicTimestamp(item.display_date, item.display_time)).toBe('')
    expect(item).not.toHaveProperty('internal_notes')
  })
})
