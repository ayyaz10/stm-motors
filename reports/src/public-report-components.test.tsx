import { describe, expect, it, jest } from '@jest/globals'
import { fireEvent, render, screen } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PublicUpdateCard, RecentProgressStrip, SectionExpansionControl } from './public-report-components'
import { defaultPublicDisplayLimits, type PublishedItem } from './report-model'

const item: PublishedItem = {
  id: 'update-1', title: 'Pages download less at startup after cache tuning', summary: 'Summary',
  why_it_matters: '', category: 'Platform', status: 'completed', featured: false,
  priority: 0, display_order: 0, created_at: '2026-12-27T00:00:00Z', completed_at: '2026-12-27',
  published_at: '2026-12-27T00:00:00Z', display_date: '2026-12-27', display_time: null,
}

describe('RecentProgressStrip', () => {
  it('renders the complete title and has no decorative navigation control', () => {
    const markup = renderToStaticMarkup(<RecentProgressStrip items={[item]} total={1} limit={defaultPublicDisplayLimits.recent} expanded={false} onToggle={jest.fn()}/> )
    expect(markup).toContain('Pages download less at startup after cache tuning')
    expect(markup).not.toContain('<a ')
    expect(markup).not.toContain('section-expansion')
    expect(markup).toContain('aria-labelledby="recent-progress-heading"')
  })

  it('provides View all and Show less without navigating away', () => {
    const onToggle = jest.fn()
    const { rerender } = render(<SectionExpansionControl total={24} shown={10} limit={10} expanded={false} viewAllLabel="View all completed work" onToggle={onToggle}/> )

    fireEvent.click(screen.getByRole('button', { name: 'View all completed work' }))
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Showing 10 of 24')).toBeTruthy()

    rerender(<SectionExpansionControl total={24} shown={24} limit={10} expanded viewAllLabel="View all completed work" onToggle={onToggle}/> )
    expect(screen.getByRole('button', { name: 'Show less' }).getAttribute('aria-expanded')).toBe('true')
  })

  it('omits the expansion control when All is selected', () => {
    const { container } = render(<SectionExpansionControl total={24} shown={24} limit="all" expanded={false} viewAllLabel="View all updates" onToggle={jest.fn()}/> )
    expect(container.innerHTML).toBe('')
  })
})

describe('public update card timestamps', () => {
  test.each(['completed', 'in_progress', 'next'] as const)('%s cards show only the timestamp components returned by the public view', status => {
    const visibleItem = { ...item, status, display_date: '2026-12-27', display_time: '14:35:00' }
    const { rerender } = render(<PublicUpdateCard item={visibleItem} detailLevel="standard"/> )
    expect(screen.getByText(status === 'completed' ? 'Completed 27 December 2026 · 14:35' : '27 December 2026 · 14:35')).toBeTruthy()

    rerender(<PublicUpdateCard item={{ ...visibleItem, display_date: null, display_time: '14:35:00' }} detailLevel="standard"/> )
    expect(screen.getByRole('time').textContent).toContain('14:35')
    expect(screen.queryByText(/27 December 2026/)).toBeNull()

    rerender(<PublicUpdateCard item={{ ...visibleItem, display_date: '2026-12-27', display_time: null }} detailLevel="standard"/> )
    expect(screen.getByRole('time').textContent).toContain('27 December 2026')
    expect(screen.getByRole('time').textContent).not.toContain('14:35')

    rerender(<PublicUpdateCard item={{ ...visibleItem, display_date: null, display_time: null }} detailLevel="standard"/> )
    expect(screen.queryByRole('time')).toBeNull()
  })
})
