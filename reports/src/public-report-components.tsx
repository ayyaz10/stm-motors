import { Check } from 'lucide-react'
import { formatPublicTimestamp, type PublicDisplayLimit, type PublishedItem } from './report-model'

export function SectionExpansionControl({
  total,
  shown,
  limit,
  expanded,
  viewAllLabel,
  onToggle,
}: {
  total: number
  shown: number
  limit: PublicDisplayLimit
  expanded: boolean
  viewAllLabel: string
  onToggle: () => void
}) {
  if (limit === 'all' || (total <= shown && !expanded)) return null
  return <div className="section-expansion">
    <span>Showing {shown} of {total}</span>
    <button className="view-all-button" type="button" aria-expanded={expanded} onClick={onToggle}>
      {expanded ? 'Show less' : viewAllLabel}
    </button>
  </div>
}

export function RecentProgressStrip({
  items,
  total,
  limit,
  expanded,
  onToggle,
}: {
  items: PublishedItem[]
  total: number
  limit: PublicDisplayLimit
  expanded: boolean
  onToggle: () => void
}) {
  return <section className="recent-strip" aria-labelledby="recent-progress-heading">
    <div className="recent-label">
      <h2 className="eyebrow" id="recent-progress-heading">Recent progress</h2>
      <p>Highlights and latest published work</p>
    </div>
    <div className="recent-items">
      {items.map(item => {
        const timestamp = formatPublicTimestamp(item.display_date, item.display_time)
        return <article className="recent-item" key={item.id}>
          <span className="recent-check" aria-hidden="true"><Check size={15}/></span>
          <div className="recent-copy">
            <h3>{item.title}</h3>
            <p>{item.category}{timestamp ? ` · ${timestamp}` : ''}</p>
          </div>
        </article>
      })}
    </div>
    <SectionExpansionControl total={total} shown={items.length} limit={limit} expanded={expanded} viewAllLabel="View all recent progress" onToggle={onToggle}/>
  </section>
}
