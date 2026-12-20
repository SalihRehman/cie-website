import { Fragment, useEffect, useState } from 'react';
import useScrollReveal, { prefersReducedMotion } from '../hooks/useScrollReveal';
import { Icon } from './Icon';
import { renderInline } from './DocsSection';

/** Animated SVG connector. A base line draws in, then dashes flow along it. */
function Connector({ orientation }) {
  const horizontal = orientation === 'h';
  const line = horizontal ? { x1: 0, y1: 2, x2: 100, y2: 2 } : { x1: 2, y1: 0, x2: 2, y2: 100 };
  return (
    <svg
      className={`pipeline__connector pipeline__connector--${orientation}`}
      viewBox={horizontal ? '0 0 100 4' : '0 0 4 100'}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <line {...line} className="pipeline__line pipeline__line--track" pathLength="1" vectorEffect="non-scaling-stroke" />
      <line {...line} className="pipeline__line pipeline__line--flow" pathLength="1" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * 8-step pipeline diagram: horizontal on desktop, two rows on tablet,
 * vertical on mobile. The highlighted step cycles automatically while the
 * diagram is visible. Hover, focus or click pins a step.
 */
export default function PipelineDiagram({ steps }) {
  const [ref, isVisible] = useScrollReveal({ threshold: 0.2 });
  const [active, setActive] = useState(0);
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    if (!isVisible || pinned || prefersReducedMotion()) return undefined;
    const timer = window.setInterval(() => {
      setActive((i) => (i + 1) % steps.length);
    }, 2200);
    return () => window.clearInterval(timer);
  }, [isVisible, pinned, steps.length]);

  const current = steps[active];

  return (
    <div className={`pipeline${isVisible ? ' is-visible' : ''}`} ref={ref}>
      <ol className="pipeline__steps">
        {steps.map((step, i) => (
          <li
            key={step.id}
            className={`pipeline__step${i === active ? ' is-active' : ''}${i < active ? ' is-done' : ''}`}
            style={{ '--i': i }}
          >
            <button
              type="button"
              className="pipeline__node"
              onMouseEnter={() => {
                setActive(i);
                setPinned(true);
              }}
              onMouseLeave={() => setPinned(false)}
              onFocus={() => {
                setActive(i);
                setPinned(true);
              }}
              onBlur={() => setPinned(false)}
              onClick={() => {
                setActive(i);
                setPinned(true);
              }}
              aria-pressed={i === active}
              aria-describedby="pipeline-detail"
            >
              <span className="pipeline__icon">
                <Icon name={step.icon} size={22} />
              </span>
              <span className="pipeline__index">{String(i + 1).padStart(2, '0')}</span>
            </button>
            <div className="pipeline__text">
              <h3 className="pipeline__title">{step.title}</h3>
              <p className="pipeline__short">{step.short}</p>
            </div>
            {i < steps.length - 1 && (
              <Fragment>
                <Connector orientation="h" />
                <Connector orientation="v" />
              </Fragment>
            )}
          </li>
        ))}
      </ol>

      <div className="pipeline__detail glass" id="pipeline-detail" aria-live="polite" key={current.id}>
        <div className="pipeline__detail-head">
          <span className="pipeline__detail-step">
            Step {active + 1} / {steps.length}
          </span>
          <h3 className="pipeline__detail-title">
            <Icon name={current.icon} size={20} /> {current.title}
          </h3>
        </div>
        <p className="pipeline__detail-text">{renderInline(current.detail)}</p>
        <dl className="pipeline__detail-meta">
          <div>
            <dt>Model</dt>
            <dd>
              <code>{current.model}</code>
            </dd>
          </div>
          <div>
            <dt>Where</dt>
            <dd>
              <code>{current.file}</code>
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
