import RevealOnScroll from './RevealOnScroll';
import { Icon, PlatformMark } from './Icon';

/** Small decorative visual rendered inside each bento card. */
function FeatureVisual({ type }) {
  switch (type) {
    case 'providers':
      return (
        <div className="fv fv--providers" aria-hidden="true">
          <div className="fv-factory">
            <Icon name="cpu" size={18} />
            <span>AI Factory</span>
          </div>
          <div className="fv-provider-lines">
            {['OpenAI', 'Anthropic', 'Gemini'].map((p, i) => (
              <div className="fv-provider" key={p} style={{ '--i': i }}>
                <span className="fv-provider__line" />
                <span className="fv-provider__chip">{p}</span>
              </div>
            ))}
          </div>
        </div>
      );
    case 'categories':
      return (
        <div className="fv fv--categories" aria-hidden="true">
          {[
            ['AI & Machine Learning', 92],
            ['Social Media Trends', 81],
            ['Marketing Strategy', 74],
            ['Security & Compliance', 69],
            ['Industry News', 48],
          ].map(([label, value], i) => (
            <div className="fv-bar" key={label} style={{ '--value': `${value}%`, '--i': i }}>
              <span className="fv-bar__label">{label}</span>
              <span className="fv-bar__track">
                <span className="fv-bar__fill" />
              </span>
              <span className="fv-bar__value">{(value / 100).toFixed(2)}</span>
            </div>
          ))}
        </div>
      );
    case 'platforms':
      return (
        <div className="fv fv--platforms" aria-hidden="true">
          <span className="fv-platform fv-platform--meta">
            <PlatformMark platform="meta" size={22} />
          </span>
          <span className="fv-platform fv-platform--linkedin">
            <PlatformMark platform="linkedin" size={22} />
          </span>
          <span className="fv-platform fv-platform--x">
            <PlatformMark platform="x" size={20} />
          </span>
        </div>
      );
    case 'rubric':
      return (
        <ul className="fv fv--rubric" aria-hidden="true">
          {[
            ['Within character limit', true],
            ['Relevance at least 0.60', true],
            ['Media attached', false],
          ].map(([label, ok], i) => (
            <li key={label} className={ok ? 'is-pass' : 'is-fail'} style={{ '--i': i }}>
              <Icon name={ok ? 'checkCircle' : 'xCircle'} size={16} />
              {label}
            </li>
          ))}
        </ul>
      );
    case 'review':
      return (
        <div className="fv fv--review" aria-hidden="true">
          {['DRAFT', 'NEEDS_REVIEW', 'APPROVED'].map((s, i) => (
            <span key={s} className={`fv-state fv-state--${s.toLowerCase()}`} style={{ '--i': i }}>
              {s.replace('_', ' ')}
            </span>
          ))}
        </div>
      );
    case 'security':
      return (
        <div className="fv fv--security" aria-hidden="true">
          <code>Authorization: Bearer eyJhbGciOi…</code>
          <code>WHERE org_id = :org_id</code>
          <code>fernet.encrypt(token)</code>
        </div>
      );
    default:
      return null;
  }
}

/**
 * Bento feature card with a cursor-following spotlight (CSS variables set on mousemove).
 */
export default function FeatureCard({ feature, index = 0 }) {
  const onMouseMove = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty('--my', `${event.clientY - rect.top}px`);
  };

  return (
    <RevealOnScroll
      as="article"
      variant="fade-up"
      delay={index * 90}
      className={`feature-card glass feature-card--${feature.area}`}
      onMouseMove={onMouseMove}
      aria-labelledby={`feature-${feature.id}`}
    >
      <span className="feature-card__spotlight" aria-hidden="true" />
      <div className="feature-card__head">
        <span className="feature-card__icon">
          <Icon name={feature.icon} size={22} />
        </span>
        <span className="feature-card__eyebrow">{feature.eyebrow}</span>
      </div>
      <h3 id={`feature-${feature.id}`} className="feature-card__title">
        {feature.title}
      </h3>
      <p className="feature-card__text">{feature.description}</p>
      <FeatureVisual type={feature.visual} />
    </RevealOnScroll>
  );
}
