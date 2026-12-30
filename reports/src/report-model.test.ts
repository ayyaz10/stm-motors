import { calculateProgress, defaultPublicDisplayLimits, displayLimitOptions, expandPublicItems, formatPublicTimestamp, hasPublicWaitingContent, isPubliclyEligibleUpdate, limitPublicItems, mapPublishedRows, normalisePublicDisplayLimits, selectPublicSectionItems, selectRecentPublicItems, selectTimelineItems, type PublishedItem, type PublishedRow } from './report-model'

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

  test('private product deployment status is omitted from the public report payload', () => {
    const [item] = mapPublishedRows([{ ...row(), deployment_status: 'live_verified' } as PublishedRow & { deployment_status: string }])
    expect(item).not.toHaveProperty('deployment_status')
  })

  test('display limits offer 5, 10, 20, All with editable section defaults', () => {
    expect(displayLimitOptions).toEqual([5, 10, 20, 'all'])
    expect(defaultPublicDisplayLimits).toEqual({ recent: 5, completed: 10, inProgress: 10, next: 5, milestones: 5, timeline: 10 })
    expect(normalisePublicDisplayLimits({ completed: 20, next: 'all', recent: 7 })).toEqual({ recent: 5, completed: 20, inProgress: 10, next: 'all', milestones: 5, timeline: 10 })
  })

  test('sections apply independent limits and All returns every eligible item with highlights first', () => {
    const items: PublishedItem[] = [
      ...Array.from({ length: 24 }, (_, index) => mapPublishedRows([row({ id: `done-${index}`, title: `Done ${index}`, status: 'completed', published_at: `2026-12-${String(index + 1).padStart(2, '0')}T10:00:00Z`, featured: index < 4 })])[0]),
      ...Array.from({ length: 12 }, (_, index) => mapPublishedRows([row({ id: `active-${index}`, title: `Active ${index}`, status: 'in_progress', published_at: `2026-12-${String(index + 1).padStart(2, '0')}T11:00:00Z` })])[0]),
      ...Array.from({ length: 7 }, (_, index) => mapPublishedRows([row({ id: `next-${index}`, title: `Next ${index}`, status: 'next', published_at: `2026-12-${String(index + 1).padStart(2, '0')}T12:00:00Z` })])[0]),
    ]
    expect(selectPublicSectionItems(items, 'completed', 10)).toHaveLength(10)
    expect(selectPublicSectionItems(items, 'completed', 10)[0].id).toBe('done-3')
    expect(selectPublicSectionItems(items, 'completed', 10).slice(0, 4).every(item => item.featured)).toBe(true)
    expect(selectPublicSectionItems(items, 'in_progress', 10)).toHaveLength(10)
    expect(selectPublicSectionItems(items, 'next', 5)).toHaveLength(5)
    expect(selectPublicSectionItems(items, 'completed', 'all')).toHaveLength(24)
    expect(selectRecentPublicItems(items, 5)).toHaveLength(5)
    expect(selectRecentPublicItems(items)[0].id).toBe('done-3')
    expect(selectTimelineItems(items, 'all')).toHaveLength(items.length)
    expect(selectTimelineItems(items, 'all')[0].id).toBe('done-3')
    expect(limitPublicItems([1, 2, 3, 4, 5, 6], defaultPublicDisplayLimits.milestones)).toEqual([1, 2, 3, 4, 5])
    expect(selectPublicSectionItems(items, 'waiting', 'all')).toEqual([])
    expect(hasPublicWaitingContent([], [])).toBe(false)
    expect(hasPublicWaitingContent([items[0]], [])).toBe(true)
    expect(hasPublicWaitingContent([], [{ id: 'approved-blocker' }])).toBe(true)
  })

  test('completed work expands beyond its configured initial count and collapses again', () => {
    const items = Array.from({ length: 24 }, (_, index) => mapPublishedRows([row({
      id: `history-${index}`, title: `History ${index}`, status: 'completed', featured: index < 4,
      published_at: `2026-12-${String(10 - index).padStart(2, '0')}T10:00:00Z`,
      display_date: index < 8 ? `2026-${index < 4 ? '12' : '11'}-${String(10 - index).padStart(2, '0')}` : null,
    })])[0])
    expect(expandPublicItems(items, 10, false)).toHaveLength(10)
    expect(expandPublicItems(items, 10, true)).toHaveLength(24)
    expect(expandPublicItems(items, 'all', false)).toHaveLength(24)
    expect(expandPublicItems(items, 'all', false).map(item => item.display_date)).toContain('2026-11-06')
  })

  test('public eligibility excludes non-published, archived, Test and internal-only rows', () => {
    const base = { workflow_state: 'published', visibility: 'management', source_type: 'manual' }
    expect(isPubliclyEligibleUpdate(base)).toBe(true)
    expect(isPubliclyEligibleUpdate({ ...base, workflow_state: 'draft' })).toBe(false)
    expect(isPubliclyEligibleUpdate({ ...base, workflow_state: 'pending_approval' })).toBe(false)
    expect(isPubliclyEligibleUpdate({ ...base, workflow_state: 'approved' })).toBe(false)
    expect(isPubliclyEligibleUpdate({ ...base, workflow_state: 'archived' })).toBe(false)
    expect(isPubliclyEligibleUpdate({ ...base, source_type: 'test' })).toBe(false)
    expect(isPubliclyEligibleUpdate({ ...base, visibility: 'internal_only' })).toBe(false)
  })
})
