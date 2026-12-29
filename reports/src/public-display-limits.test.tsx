import { fireEvent, render, screen } from '@testing-library/react'
import { defaultPublicDisplayLimits } from './report-model'
import { PublicDisplayLimitsPanel, type PublicDisplayCounts } from './public-display-limits'

const counts: PublicDisplayCounts = {
  recent: 24, completed: 18, inProgress: 7, next: 9, milestones: 6, timeline: 24,
  published: 24, highlighted: 4,
}

describe('PublicDisplayLimitsPanel', () => {
  test('shows section defaults, public counts, and does not imply a publication change', () => {
    render(<PublicDisplayLimitsPanel value={defaultPublicDisplayLimits} counts={counts} onChange={jest.fn()}/> )

    expect(screen.getByRole('heading', { name: 'Public report display' })).toBeInTheDocument()
    expect(screen.getByText('Published: 24 · Highlighted: 4')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Completed display limit' })).toHaveValue('10')
    expect(screen.getByText('Showing 10 of 18')).toBeInTheDocument()
    expect(screen.getAllByRole('option', { name: 'All' })[0]).toHaveValue('all')
    expect(screen.getByText(/They do not change publication status/)).toBeInTheDocument()
  })

  test('immediately reports a selected All limit through the change callback', () => {
    const onChange = jest.fn()
    render(<PublicDisplayLimitsPanel value={defaultPublicDisplayLimits} counts={counts} onChange={onChange}/> )

    fireEvent.change(screen.getByRole('combobox', { name: 'Next display limit' }), { target: { value: 'all' } })
    expect(onChange).toHaveBeenCalledWith('next', 'all')
  })
})
