import StatusBadge from './StatusBadge';
import { Icon } from './Icon';
import { timeAgo } from '../utils/format';

function formatDate(value) {
  if (!value) return '';
  const d = new Date(value);
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/**
 * Publish state for one draft/job: badge, schedule/retry time, attempts,
 * the platform's error message and a clickable post URL once published.
 * @param {{ status: string, scheduledAt?: string, nextAttemptAt?: string, attempts?: number,
 *           maxAttempts?: number, error?: string, postUrl?: string, compact?: boolean }} props
 */
export default function PublishStatus({ status, scheduledAt, nextAttemptAt, attempts, maxAttempts = 3, error, postUrl, compact }) {
  if (!status) return null;
  const retrying = status === 'SCHEDULED' && attempts > 0;

  return (
    <div className={`publish-status${compact ? ' publish-status--compact' : ''}`}>
      <div className="publish-status__row">
        <StatusBadge status={status} size="sm" label={retrying ? `Retry ${attempts + 1}/${maxAttempts}` : undefined} />
        {status === 'SCHEDULED' && (
          <span className="publish-status__meta">
            <Icon name="clock" size={14} />
            {retrying ? `next try ${timeAgo(nextAttemptAt)}` : formatDate(scheduledAt)}
          </span>
        )}
        {attempts > 0 && status !== 'SCHEDULED' && (
          <span className="publish-status__meta">
            {attempts} attempt{attempts === 1 ? '' : 's'}
          </span>
        )}
      </div>
      {postUrl && (
        <a className="publish-status__link" href={postUrl} target="_blank" rel="noopener noreferrer">
          <Icon name="external" size={14} /> View live post
        </a>
      )}
      {error && status !== 'PUBLISHED' && (
        <p className="publish-status__error" role={status === 'FAILED' ? 'alert' : undefined}>
          <Icon name="alert" size={14} /> {error}
        </p>
      )}
    </div>
  );
}
