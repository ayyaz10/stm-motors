import { calculateProgress, expandPublicItems, formatPublicTimestamp, groupCompletedHistoryByPeriod, hasPublicWaitingContent, limitPublicItems, mapPublishedRows, publicReportLimits, selectPublicSectionItems, selectRecentPublicItems, selectTimelineItems, type PublishedItem, type PublishedRow } from './report-model'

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

  test('public section limits stay compact and explicit highlights lead each status group', () => {
    const items: PublishedItem[] = [
      ...Array.from({ length: 7 }, (_, index) => mapPublishedRows([row({ id: `done-${index}`, title: `Done ${index}`, status: 'completed', published_at: `2026-12-${String(index + 1).padStart(2, '0')}T10:00:00Z`, featured: index === 0 })])[0]),
      ...Array.from({ length: 7 }, (_, index) => mapPublishedRows([row({ id: `active-${index}`, title: `Active ${index}`, status: 'in_progress', published_at: `2026-12-${String(index + 1).padStart(2, '0')}T11:00:00Z` })])[0]),
      ...Array.from({ length: 5 }, (_, index) => mapPublishedRows([row({ id: `next-${index}`, title: `Next ${index}`, status: 'next', published_at: `2026-12-${String(index + 1).padStart(2, '0')}T12:00:00Z` })])[0]),
    ]
    expect(selectPublicSectionItems(items, 'completed', publicReportLimits.completed)).toHaveLength(4)
    expect(selectPublicSectionItems(items, 'completed', publicReportLimits.completed)[0].id).toBe('done-0')
    expect(selectPublicSectionItems(items, 'in_progress', publicReportLimits.inProgress)).toHaveLength(5)
    expect(selectPublicSectionItems(items, 'next', publicReportLimits.next)).toHaveLength(3)
    expect(selectRecentPublicItems(items)).toHaveLength(5)
    expect(selectRecentPublicItems(items)[0].id).toBe('done-0')
    expect(selectTimelineItems(items)).toHaveLength(5)
    expect(selectTimelineItems(items)[0].id).toBe('active-6')
    expect(limitPublicItems([1, 2, 3, 4, 5], publicReportLimits.milestones)).toEqual([1, 2, 3, 4])
    expect(selectPublicSectionItems(items, 'waiting', publicReportLimits.waiting)).toEqual([])
    expect(hasPublicWaitingContent([], [])).toBe(false)
    expect(hasPublicWaitingContent([items[0]], [])).toBe(true)
    expect(hasPublicWaitingContent([], [{ id: 'approved-blocker' }])).toBe(true)
  })

  test('completed work expands and collapses, with older dated history grouped by its visible period', () => {
    const items = Array.from({ length: 10 }, (_, index) => mapPublishedRows([row({
      id: `history-${index}`, title: `History ${index}`, status: 'completed', featured: index < 4,
      published_at: `2026-12-${String(10 - index).padStart(2, '0')}T10:00:00Z`,
      display_date: index < 8 ? `2026-${index < 4 ? '12' : '11'}-${String(10 - index).padStart(2, '0')}` : null,
    })])[0])
    expect(expandPublicItems(items, publicReportLimits.completed, false)).toHaveLength(4)
    expect(expandPublicItems(items, publicReportLimits.completed, true)).toHaveLength(10)
    const older = expandPublicItems(items, publicReportLimits.completed, true).slice(publicReportLimits.completed)
    expect(groupCompletedHistoryByPeriod(older).map(group => group.period)).toEqual(['November 2026', 'Date not shown'])
  })
})
