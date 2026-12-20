import { useRef, useState } from 'react';
import CodeBlock from './CodeBlock';
import { Icon } from './Icon';
import { renderInline } from './DocsSection';

/**
 * Interactive tech-stack tabs. Selecting a card swaps the detail panel.
 * Implements the WAI-ARIA tabs pattern (arrow keys, Home, End).
 */
export default function ArchitectureCards({ items }) {
  const [active, setActive] = useState(0);
  const tabRefs = useRef([]);
  const current = items[active];

  const focusTab = (index) => {
    const next = (index + items.length) % items.length;
    setActive(next);
    const el = tabRefs.current[next];
    if (el) el.focus();
  };

  const onKeyDown = (event) => {
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        event.preventDefault();
        focusTab(active + 1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        event.preventDefault();
        focusTab(active - 1);
        break;
      case 'Home':
        event.preventDefault();
        focusTab(0);
        break;
      case 'End':
        event.preventDefault();
        focusTab(items.length - 1);
        break;
      default:
    }
  };

  return (
    <div className="arch">
      <div className="arch__tabs" role="tablist" aria-label="Technology stack" onKeyDown={onKeyDown}>
        {items.map((item, i) => (
          <button
            key={item.id}
            ref={(el) => {
              tabRefs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`arch-tab-${item.id}`}
            aria-selected={i === active}
            aria-controls={`arch-panel-${item.id}`}
            tabIndex={i === active ? 0 : -1}
            className={`arch-tab glass${i === active ? ' is-active' : ''}`}
            style={{ '--tech-color': item.color, '--i': i }}
            onClick={() => setActive(i)}
          >
            <span className="arch-tab__icon">
              <Icon name={item.icon} size={22} />
            </span>
            <span className="arch-tab__text">
              <span className="arch-tab__name">{item.name}</span>
              <span className="arch-tab__tagline">{item.tagline}</span>
            </span>
          </button>
        ))}
      </div>

      <div
        key={current.id}
        className="arch__panel glass"
        role="tabpanel"
        id={`arch-panel-${current.id}`}
        aria-labelledby={`arch-tab-${current.id}`}
        style={{ '--tech-color': current.color }}
        tabIndex={0}
      >
        <div className="arch__panel-copy">
          <p className="eyebrow">{current.tagline}</p>
          <h3 className="arch__panel-title">{current.name}</h3>
          <p className="arch__panel-text">{renderInline(current.description)}</p>
          <ul className="check-list">
            {current.bullets.map((b) => (
              <li key={b}>
                <Icon name="check" size={16} />
                <span>{renderInline(b)}</span>
              </li>
            ))}
          </ul>
          <div className="chip-row">
            {current.modules.map((m) => (
              <code className="chip" key={m}>
                {m}
              </code>
            ))}
          </div>
        </div>
        <div className="arch__panel-code">
          <CodeBlock code={current.snippet.code} lang={current.snippet.lang} title={current.snippet.title} />
        </div>
      </div>
    </div>
  );
}
