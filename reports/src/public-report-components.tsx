import { Check } from 'lucide-react'
import { formatPublicTimestamp, type PublishedItem } from './report-model'

export function RecentProgressStrip({ items }: { items: PublishedItem[] }) {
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
  </section>
}
