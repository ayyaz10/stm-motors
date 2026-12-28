import { describe, expect, it } from '@jest/globals'
import { renderToStaticMarkup } from 'react-dom/server'
import { RecentProgressStrip } from './public-report-components'
import type { PublishedItem } from './report-model'

const item: PublishedItem = {
  id: 'update-1', title: 'Pages download less at startup after cache tuning', summary: 'Summary',
  why_it_matters: '', category: 'Platform', status: 'completed', featured: false,
  priority: 0, display_order: 0, created_at: '2026-12-27T00:00:00Z', completed_at: '2026-12-27',
  published_at: '2026-12-27T00:00:00Z', display_date: '2026-12-27', display_time: null,
}

describe('RecentProgressStrip', () => {
  it('renders the complete title and has no decorative navigation control', () => {
    const markup = renderToStaticMarkup(<RecentProgressStrip items={[item]}/>)
    expect(markup).toContain('Pages download less at startup after cache tuning')
    expect(markup).not.toContain('<button')
    expect(markup).not.toContain('<a ')
    expect(markup).toContain('aria-labelledby="recent-progress-heading"')
  })
})
