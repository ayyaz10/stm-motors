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
