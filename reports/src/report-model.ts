export type PublishedItem = {
  id: string
  title: string
  summary: string
  why_it_matters: string
  category: string
  status: string
  featured: boolean
  priority: number | null
  display_order: number | null
  created_at: string | null
  completed_at: string | null
  published_at: string | null
  display_date: string | null
  display_time: string | null
}

export type PublishedRow = Omit<PublishedItem, 'id' | 'title' | 'summary' | 'why_it_matters' | 'category' | 'status' | 'featured' | 'priority' | 'display_order' | 'created_at' | 'completed_at' | 'published_at'> & {
  id: string | null
  title: string | null
  summary: string | null
  why_it_matters: string | null
  category: string | null
  status: string | null
  featured: boolean | null
  priority: number | null
  display_order: number | null
  created_at: string | null
  completed_at: string | null
  published_at: string | null
  display_date: string | null
  display_time: string | null
}

export const displayLimitOptions = [5, 10, 20, 'all'] as const
export type PublicDisplayLimit = typeof displayLimitOptions[number]
export type PublicDisplayLimits = {
  recent: PublicDisplayLimit
  completed: PublicDisplayLimit
  inProgress: PublicDisplayLimit
  next: PublicDisplayLimit
  milestones: PublicDisplayLimit
  timeline: PublicDisplayLimit
}

export const defaultPublicDisplayLimits: PublicDisplayLimits = {
  recent: 5,
  completed: 10,
  inProgress: 10,
  next: 5,
  milestones: 5,
  timeline: 10,
}

export const waitingDisplayLimit: PublicDisplayLimit = 'all'

export function isPubliclyEligibleUpdate(item: { workflow_state: string; visibility: string; source_type?: string | null }): boolean {
  return item.workflow_state === 'published' && item.visibility === 'management' && item.source_type !== 'test'
}

export function normalisePublicDisplayLimits(value: Partial<Record<keyof PublicDisplayLimits, unknown>> | null | undefined): PublicDisplayLimits {
  const normalise = (key: keyof PublicDisplayLimits): PublicDisplayLimit => {
    const candidate = value?.[key]
    return displayLimitOptions.includes(candidate as PublicDisplayLimit) ? candidate as PublicDisplayLimit : defaultPublicDisplayLimits[key]
  }
  return {
    recent: normalise('recent'),
    completed: normalise('completed'),
    inProgress: normalise('inProgress'),
    next: normalise('next'),
    milestones: normalise('milestones'),
    timeline: normalise('timeline'),
  }
}

function newestFirst(a: PublishedItem, b: PublishedItem): number {
  return (b.published_at ?? '').localeCompare(a.published_at ?? '') || (a.display_order ?? 0) - (b.display_order ?? 0)
}

export function prioritizePublicItems(items: PublishedItem[]): PublishedItem[] {
  return items.slice().sort((a, b) => Number(b.featured) - Number(a.featured) || newestFirst(a, b))
}

export function selectPublicSectionItems(items: PublishedItem[], status: string, limit: PublicDisplayLimit | number): PublishedItem[] {
  return limitPublicItems(prioritizePublicItems(items.filter(item => item.status === status)), limit)
}

export function selectRecentPublicItems(items: PublishedItem[], limit: PublicDisplayLimit | number = defaultPublicDisplayLimits.recent): PublishedItem[] {
  return limitPublicItems(prioritizePublicItems(items), limit)
}

export function selectTimelineItems(items: PublishedItem[], limit: PublicDisplayLimit | number = defaultPublicDisplayLimits.timeline): PublishedItem[] {
  return limitPublicItems(prioritizePublicItems(items), limit)
}

export function hasPublicWaitingContent(waitingItems: PublishedItem[], approvedBlockers: unknown[]): boolean {
  return waitingItems.length > 0 || approvedBlockers.length > 0
}

export function expandPublicItems(items: PublishedItem[], limit: PublicDisplayLimit | number, expanded: boolean): PublishedItem[] {
  return expanded ? items : limitPublicItems(items, limit)
}

export function limitPublicItems<T>(items: T[], limit: PublicDisplayLimit | number): T[] {
  return limit === 'all' ? items.slice() : items.slice(0, Math.max(0, limit))
}

export type CompletedPeriod = { period: string; items: PublishedItem[] }

export function groupCompletedHistoryByPeriod(items: PublishedItem[]): CompletedPeriod[] {
  const groups = new Map<string, PublishedItem[]>()
  for (const item of items) {
    const match = item.display_date?.match(/^(\d{4})-(\d{2})/)
    const key = match ? `${match[1]}-${match[2]}` : 'undated'
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  return [...groups.entries()].sort(([a], [b]) => a === 'undated' ? 1 : b === 'undated' ? -1 : b.localeCompare(a)).map(([key, groupItems]) => ({
    period: key === 'undated'
      ? 'Date not shown'
      : new Date(`${key}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
    items: groupItems,
  }))
}

export function mapPublishedRows(rows: PublishedRow[]): PublishedItem[] {
  return rows.filter((row): row is PublishedRow & { id: string; title: string; summary: string } => Boolean(row.id && row.title && row.summary))
    .map(row => ({
      id: row.id,
      title: row.title,
      summary: row.summary,
      why_it_matters: row.why_it_matters ?? '',
      category: row.category ?? 'Platform',
      status: row.status ?? 'next',
      featured: row.featured ?? false,
      priority: row.priority,
      display_order: row.display_order,
      created_at: row.created_at,
      completed_at: row.completed_at,
      published_at: row.published_at,
      display_date: row.display_date,
      display_time: row.display_time,
    }))
}

export function formatPublicTimestamp(date: string | null, time: string | null): string {
  const parts: string[] = []
  if (date) {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00`) : new Date(date)
    if (!Number.isNaN(day.getTime())) parts.push(day.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))
  }
  if (time) {
    const match = time.match(/^(\d{2}:\d{2})/)
    if (match) parts.push(match[1])
  }
  return parts.join(' · ')
}

export function calculateProgress(mode: 'automatic' | 'manual', manualValue: number | null, items: PublishedItem[]): number {
  if (mode === 'manual') return Math.max(0, Math.min(100, manualValue ?? 0))
  if (items.length === 0) return 0
  return Math.round(items.filter(item => item.status === 'completed').length / items.length * 100)
}
