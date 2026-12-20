/**
 * Shimmering placeholder blocks shown while async data loads.
 */
export default function Skeleton({ width = '100%', height = 14, radius, className = '', style }) {
  return (
    <span
      className={`skeleton ${className}`}
      style={{ width, height, borderRadius: radius, ...style }}
      aria-hidden="true"
    />
  );
}

/** A card-shaped skeleton matching the demo source item card. */
export function SkeletonCard() {
  return (
    <div className="skeleton-card glass" aria-hidden="true">
      <div className="skeleton-card__row">
        <Skeleton width={88} height={22} radius={999} />
        <Skeleton width={64} height={14} />
      </div>
      <Skeleton width="85%" height={20} />
      <Skeleton width="60%" height={20} />
      <Skeleton width="100%" height={12} style={{ marginTop: 8 }} />
      <Skeleton width="92%" height={12} />
      <div className="skeleton-card__row" style={{ marginTop: 12 }}>
        <Skeleton width={110} height={36} radius={10} />
        <Skeleton width={90} height={36} radius={10} />
      </div>
    </div>
  );
}

/** A list of short rows (event feed placeholder). */
export function SkeletonList({ rows = 5 }) {
  return (
    <div className="skeleton-list" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div className="skeleton-list__row" key={i}>
          <Skeleton width={32} height={32} radius={10} />
          <div className="skeleton-list__text">
            <Skeleton width={`${70 - (i % 3) * 12}%`} height={12} />
            <Skeleton width="40%" height={10} />
          </div>
        </div>
      ))}
    </div>
  );
}
