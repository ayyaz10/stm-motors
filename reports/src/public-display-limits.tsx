import { displayLimitOptions, type PublicDisplayLimit, type PublicDisplayLimits } from './report-model'

export type PublicDisplayCounts = Record<keyof PublicDisplayLimits, number> & {
  published: number
  highlighted: number
}

const sections: { key: keyof PublicDisplayLimits; label: string }[] = [
  { key: 'recent', label: 'Recent Progress' },
  { key: 'completed', label: 'Completed' },
  { key: 'inProgress', label: 'Currently in Progress' },
  { key: 'next', label: 'Next' },
  { key: 'milestones', label: 'Milestones' },
  { key: 'timeline', label: 'Latest Timeline' },
]

function shownCount(count: number, limit: PublicDisplayLimit): number {
  return limit === 'all' ? count : Math.min(count, limit)
}

export function PublicDisplayLimitsPanel({
  value,
  counts,
  onChange,
}: {
  value: PublicDisplayLimits
  counts: PublicDisplayCounts
  onChange: (key: keyof PublicDisplayLimits, limit: PublicDisplayLimit) => void
}) {
  return <section className="public-display-limits" aria-labelledby="public-display-heading">
    <div className="public-display-heading">
      <div>
        <h3 id="public-display-heading">Public report display</h3>
        <p className="muted">These settings control how much published content management sees. They do not change publication status.</p>
      </div>
      <p className="public-display-count" aria-live="polite">Published: {counts.published} · Highlighted: {counts.highlighted}</p>
    </div>
    <div className="public-display-grid">
      {sections.map(({ key, label }) => <label className="public-display-field" key={key}>
        <span>{label}</span>
        <select aria-label={`${label} display limit`} value={value[key]} onChange={event => {
          const limit: PublicDisplayLimit = event.target.value === 'all' ? 'all' : Number(event.target.value) as 5 | 10 | 20
          onChange(key, limit)
        }}>
          {displayLimitOptions.map(option => <option key={option} value={option}>{option === 'all' ? 'All' : option}</option>)}
        </select>
        <small>Showing {shownCount(counts[key], value[key])} of {counts[key]}</small>
      </label>)}
    </div>
  </section>
}
