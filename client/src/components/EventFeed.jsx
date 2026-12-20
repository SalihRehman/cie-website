import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { SkeletonList } from './Skeleton';
import { platformLabel, score, timeAgo } from '../utils/format';

const EVENT_META = {
  SOURCE_DISCOVERED: { icon: 'rss', label: 'Source discovered', tone: 'info' },
  CLASSIFIED: { icon: 'tag', label: 'Classified', tone: 'primary' },
  GENERATED: { icon: 'sparkles', label: 'Draft generated', tone: 'accent' },
  POSTER_GENERATED: { icon: 'image', label: 'Poster generated', tone: 'accent' },
  QC_PASSED: { icon: 'shield', label: 'QC passed', tone: 'success' },
  QC_FAILED: { icon: 'alert', label: 'QC flagged → needs review', tone: 'warning' },
  APPROVED: { icon: 'checkCircle', label: 'Approved', tone: 'success' },
  SCHEDULED: { icon: 'clock', label: 'Scheduled', tone: 'info' },
  PUBLISHED: { icon: 'send', label: 'Published', tone: 'success' },
  FAILED: { icon: 'xCircle', label: 'Publish failed', tone: 'danger' },
};

/** One-line human summary of an event payload. */
function describe(event) {
  const p = event.payload || {};
  switch (event.event_type) {
    case 'SOURCE_DISCOVERED':
      return `${p.source || 'Source'} via ${p.worker || 'monitoring'}${p.feed_type ? ` (${p.feed_type})` : ''}`;
    case 'CLASSIFIED':
      return `${p.category} · relevance ${score(p.relevance_score)}${p.decision ? ` · ${p.decision.replace('_', ' ').toLowerCase()}` : ''}`;
    case 'GENERATED':
      return `${platformLabel(p.platform)}${p.characters ? ` · ${p.characters} chars` : ''}`;
    case 'QC_PASSED':
    case 'QC_FAILED': {
      const failed = Array.isArray(p.checks) ? p.checks.filter((c) => !c.passed).map((c) => c.label) : [];
      const reason = p.reason || (failed.length ? failed.join(', ') : '');
      return `${platformLabel(p.platform)} · score ${score(p.score)}${reason ? ` · ${reason}` : ''}`;
    }
    case 'POSTER_GENERATED':
      return `${platformLabel(p.platform)}${p.template ? ` · ${p.template}` : ''}${p.headline ? ` · “${p.headline}”` : ''}`;
    case 'APPROVED':
      return `${platformLabel(p.platform)} · from ${String(p.previous_status || 'draft').replace('_', ' ').toLowerCase()}`;
    default:
      return p.platform ? platformLabel(p.platform) : '';
  }
}

/**
 * Live event feed for the demo. Events that arrive after the first render get
 * a highlight animation.
 */
export default function EventFeed({ events, loading, error }) {
  const seen = useRef(null);
  const [freshIds, setFreshIds] = useState(() => new Set());

  useEffect(() => {
    if (!events.length) return;
    if (seen.current === null) {
      seen.current = new Set(events.map((e) => e.id));
      return;
    }
    const fresh = events.filter((e) => !seen.current.has(e.id)).map((e) => e.id);
    fresh.forEach((id) => seen.current.add(id));
    if (fresh.length) setFreshIds(new Set(fresh));
  }, [events]);

  if (loading && !events.length) return <SkeletonList rows={6} />;

  if (error && !events.length) {
    return (
      <p className="event-feed__empty">
        <Icon name="alert" size={18} /> Event feed unavailable.
      </p>
    );
  }

  if (!events.length) {
    return <p className="event-feed__empty">No pipeline events yet.</p>;
  }

  return (
    <ol className="event-feed" aria-label="Pipeline events, newest first">
      {events.map((event) => {
        const meta = EVENT_META[event.event_type] || { icon: 'activity', label: event.event_type, tone: 'info' };
        return (
          <li key={event.id} className={`event event--${meta.tone}${freshIds.has(event.id) ? ' is-fresh' : ''}`}>
            <span className="event__icon">
              <Icon name={meta.icon} size={16} />
            </span>
            <div className="event__body">
              <p className="event__title">
                {meta.label}
                {event.source_item_id && <span className="event__item">#{event.source_item_id}</span>}
              </p>
              {event.source_title && <p className="event__source">{event.source_title}</p>}
              <p className="event__detail">{describe(event)}</p>
            </div>
            <time className="event__time" dateTime={event.created_at} title={new Date(event.created_at).toLocaleString()}>
              {timeAgo(event.created_at)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}
