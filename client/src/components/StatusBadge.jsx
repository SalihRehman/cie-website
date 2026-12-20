import { humanizeStatus } from '../utils/format';

/** Statuses that represent "something is happening / waiting": shown with a pulsing dot. */
const LIVE = new Set(['NEW', 'NEEDS_REVIEW', 'SCHEDULED', 'PUBLISHING', 'ONLINE', 'CHECKING', 'LIVE', 'NEEDS_RECONNECT']);

/**
 * Pill-shaped status badge. Colours come from `.badge--{status}` in components.css.
 * @param {{ status: string, pulse?: boolean, label?: string, size?: 'sm'|'md' }} props
 */
export default function StatusBadge({ status = '', pulse, label, size = 'md' }) {
  const key = status.toLowerCase().replace(/[^a-z_]/g, '');
  const isLive = pulse !== undefined ? pulse : LIVE.has(status);

  return (
    <span className={`badge badge--${key} badge--${size}${isLive ? ' badge--live' : ''}`}>
      <span className="badge__dot" aria-hidden="true" />
      {label || humanizeStatus(status)}
    </span>
  );
}
