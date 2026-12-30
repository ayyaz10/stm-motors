import { Check, Sparkles } from 'lucide-react'
import { formatPublicTimestamp, type PublicDisplayLimit, type PublishedItem } from './report-model'

const statusLabel = (value: string) => value.replaceAll('_', ' ').replace(/^./, character => character.toUpperCase())

export function PublicUpdateCard({ item, detailLevel }: { item: PublishedItem; detailLevel: 'minimal' | 'standard' | 'detailed' }) {
  const timestamp = formatPublicTimestamp(item.display_date, item.display_time)
  const dateTime = item.display_date ? `${item.display_date}${item.display_time ? `T${item.display_time}` : ''}` : item.display_time ?? undefined
  return <article className={`update-card ${item.featured ? 'featured-card' : ''}`}>
    <div className="public-card-labels">
      {item.featured && <span className="feature-label"><Sparkles size={13} aria-hidden="true"/> HIGHLIGHT</span>}
      <span className="category-label">{item.category}</span>
      <span className={`public-work-status ${item.status}`}>{statusLabel(item.status)}</span>
    </div>
    {timestamp && item.status !== 'completed' && <time className="public-item-time" dateTime={dateTime}>{timestamp}</time>}
    <h3>{item.title}</h3>
    <p>{item.summary}</p>
    {detailLevel !== 'minimal' && item.why_it_matters && <div className="why"><span>WHY IT MATTERS</span>{item.why_it_matters}</div>}
    {item.status === 'completed' && timestamp && <time className="date-tag" dateTime={dateTime}><Check size={13} aria-hidden="true"/> Completed {timestamp}</time>}
  </article>
}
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
