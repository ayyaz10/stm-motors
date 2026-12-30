import { Check, Flag, Sparkles } from 'lucide-react'
import { formatPublicTimestamp, type PublicDisplayLimit, type PublishedItem } from './report-model'

const statusLabel = (value: string) => value.replaceAll('_', ' ').replace(/^./, character => character.toUpperCase())

export type PublicMilestone = {
  id: string
  title: string
  description: string
  status: 'planned' | 'in_progress' | 'completed' | 'waiting'
  display_date?: string | null
}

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
            <p>{item.category}{timestamp ? ` Â· ${timestamp}` : ''}</p>
          </div>
        </article>
      })}
    </div>
    <SectionExpansionControl total={total} shown={items.length} limit={limit} expanded={expanded} viewAllLabel="View all recent progress" onToggle={onToggle}/>
  </section>
}

export function PublicMilestones({
  milestones,
  total,
  limit,
  expanded,
  onToggle,
}: {
  milestones: PublicMilestone[]
  total: number
  limit: PublicDisplayLimit
  expanded: boolean
  onToggle: () => void
}) {
  return <section className="milestone-section" aria-labelledby="milestones-heading">
    <div className="milestone-section-heading">
      <div className="milestone-section-title">
        <span className="section-number" aria-hidden="true">05</span>
        <div>
          <h2 id="milestones-heading">Milestones</h2>
          <p>Key project markers and target dates</p>
        </div>
      </div>
      <span className="count-label">{total} PROJECT {total === 1 ? 'MARKER' : 'MARKERS'}</span>
    </div>
    <div className="milestone-grid" data-count={milestones.length} aria-label="Project milestones">
      {milestones.map((milestone, index) => {
        const date = milestone.display_date ? formatPublicTimestamp(milestone.display_date, null) : ''
        return <article className="milestone-card" key={milestone.id}>
          <div className="milestone-card-top">
            <span className={`milestone-icon ${milestone.status}`} aria-hidden="true"><Flag size={15}/></span>
            <span className="milestone-index">MILESTONE {String(index + 1).padStart(2, '0')}</span>
          </div>
          <h3>{milestone.title}</h3>
          {milestone.description && <p>{milestone.description}</p>}
          <div className="milestone-bottom">
            <span className={`milestone-state ${milestone.status}`}>{statusLabel(milestone.status)}</span>
            {date && <time className="milestone-date" dateTime={milestone.display_date ?? undefined}>
              <span>{milestone.status === 'completed' ? 'Completed' : 'Target'}</span> {date}
            </time>}
          </div>
        </article>
      })}
    </div>
    <SectionExpansionControl total={total} shown={milestones.length} limit={limit} expanded={expanded} viewAllLabel="View all milestones" onToggle={onToggle}/>
  </section>
}

