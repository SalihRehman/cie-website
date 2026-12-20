/** Formatting helpers shared by demo components. */

const UNITS = [
  ['year', 60 * 60 * 24 * 365],
  ['month', 60 * 60 * 24 * 30],
  ['day', 60 * 60 * 24],
  ['hour', 60 * 60],
  ['minute', 60],
];

const rtf =
  typeof Intl !== 'undefined' && Intl.RelativeTimeFormat
    ? new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
    : null;

/** "5 minutes ago", "yesterday", "just now". */
export function timeAgo(value) {
  const date = value instanceof Date ? value : new Date(value);
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const abs = Math.abs(seconds);
  if (Number.isNaN(abs)) return '';
  if (abs < 45) return 'just now';

  for (const [unit, size] of UNITS) {
    if (abs >= size || unit === 'minute') {
      const amount = Math.round(seconds / size);
      return rtf ? rtf.format(amount, unit) : `${Math.abs(amount)} ${unit}s ago`;
    }
  }
  return '';
}

export const PLATFORM_LABELS = {
  linkedin: 'LinkedIn',
  x: 'X (Twitter)',
  facebook: 'Facebook Page',
  instagram: 'Instagram Business',
};

export function platformLabel(platform) {
  return PLATFORM_LABELS[platform] || platform;
}

/** 0.874 -> "0.87" */
export function score(value) {
  return value === null || value === undefined ? '—' : Number(value).toFixed(2);
}

export function humanizeStatus(status = '') {
  return status
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}
