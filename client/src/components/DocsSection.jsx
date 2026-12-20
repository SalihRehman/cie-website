import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import CodeBlock from './CodeBlock';
import RevealOnScroll from './RevealOnScroll';
import { Icon } from './Icon';

/**
 * Render minimal inline markup: `code` and **bold**.
 * Returns React nodes (never raw HTML), so it is XSS-safe.
 */
export function renderInline(text) {
  if (!text) return null;
  const parts = String(text).split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 1) {
      return <code key={i}>{part.slice(1, -1)}</code>;
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 3) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}

/** Visual state machine for content status. */
export function StatusFlowDiagram() {
  // Node boxes are 140x48. Labels are placed in clear space beside their edges.
  const nodes = [
    { id: 'DRAFT', x: 20, y: 130 },
    { id: 'NEEDS_REVIEW', x: 210, y: 30 },
    { id: 'APPROVED', x: 400, y: 130 },
    { id: 'SCHEDULED', x: 620, y: 130 },
    { id: 'PUBLISHED', x: 810, y: 64 },
    { id: 'FAILED', x: 810, y: 196 },
  ];
  const edges = [
    { d: 'M160 140 C 188 140, 182 54, 210 54', label: 'QC flags / manual', lx: 112, ly: 98 },
    { d: 'M350 54 C 378 54, 372 140, 400 140', label: 'Reviewer approves', lx: 462, ly: 100 },
    { d: 'M160 166 L 400 166', label: 'QC pass', lx: 280, ly: 192 },
    { d: 'M540 154 L 620 154', label: 'PublishJob', lx: 580, ly: 144 },
    { d: 'M760 146 C 786 146, 784 88, 810 88', label: 'Adapter success', lx: 880, ly: 52 },
    { d: 'M760 162 C 786 162, 784 220, 810 220', label: 'Adapter error', lx: 880, ly: 262, failed: true },
  ];

  return (
    <figure className="state-flow">
      <div className="state-flow__scroll" tabIndex={0} aria-label="Content status diagram, scrollable">
        <svg
          viewBox="0 0 970 275"
          className="state-flow__svg"
          role="img"
          aria-labelledby="state-flow-title state-flow-desc"
        >
          <title id="state-flow-title">Content status flow</title>
          <desc id="state-flow-desc">
            DRAFT moves to NEEDS_REVIEW when QC flags it or configuration requires review, otherwise directly to
            APPROVED. NEEDS_REVIEW moves to APPROVED after a reviewer approves. APPROVED moves to SCHEDULED, which ends
            in PUBLISHED or FAILED.
          </desc>
          <defs>
            <marker id="sf-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" className="state-flow__arrow" />
            </marker>
            <marker id="sf-arrow-fail" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" className="state-flow__arrow state-flow__arrow--fail" />
            </marker>
          </defs>

          {edges.map((e, i) => (
            <g key={e.d} className={`state-flow__edge${e.failed ? ' is-fail' : ''}`} style={{ '--i': i }}>
              <path d={e.d} className="state-flow__path" markerEnd={`url(#${e.failed ? 'sf-arrow-fail' : 'sf-arrow'})`} />
              <path d={e.d} className="state-flow__pulse" />
              <text x={e.lx} y={e.ly} className="state-flow__label" textAnchor="middle">
                {e.label}
              </text>
            </g>
          ))}

          {nodes.map((n) => (
            <g key={n.id} className={`state-flow__node state-flow__node--${n.id.toLowerCase()}`} transform={`translate(${n.x} ${n.y})`}>
              <rect width="140" height="48" rx="12" />
              <circle cx="20" cy="24" r="5" className="state-flow__dot" />
              <text x="78" y="29" textAnchor="middle">
                {n.id}
              </text>
            </g>
          ))}
        </svg>
      </div>
      <figcaption className="state-flow__caption">
        <code>DRAFT</code> → <code>NEEDS_REVIEW</code> (if QC flags or manual config) → <code>APPROVED</code> →{' '}
        <code>SCHEDULED</code> → <code>PUBLISHED</code> / <code>FAILED</code>
      </figcaption>
    </figure>
  );
}

function Table({ block }) {
  const codeCols = new Set(block.codeColumns || []);
  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label={`${block.columns.join(', ')} table`}>
      <table className="doc-table">
        <thead>
          <tr>
            {block.columns.map((c) => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row) => (
            <tr key={row.join('|')}>
              {row.map((cell, ci) => (
                <td key={ci} data-label={block.columns[ci]}>
                  {codeCols.has(ci) ? <code>{cell}</code> : renderInline(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Block({ block }) {
  switch (block.type) {
    case 'p':
      return <p className="doc-p">{renderInline(block.text)}</p>;
    case 'h3':
      return <h3 className="doc-h3">{block.text}</h3>;
    case 'list':
      return (
        <ul className="doc-list">
          {block.items.map((item) => (
            <li key={item}>{renderInline(item)}</li>
          ))}
        </ul>
      );
    case 'table':
      return <Table block={block} />;
    case 'code':
      return <CodeBlock code={block.code} lang={block.lang} title={block.title} />;
    case 'callout':
      return (
        <aside className={`callout callout--${block.variant || 'info'}`}>
          <span className="callout__icon">
            <Icon name={block.variant === 'warning' ? 'alert' : 'info'} size={18} />
          </span>
          <div>
            {block.title && <p className="callout__title">{block.title}</p>}
            <p className="callout__text">{renderInline(block.text)}</p>
          </div>
        </aside>
      );
    case 'flow':
      return (
        <ol className="flow">
          {block.steps.map((step, i) => (
            <li key={step} className="flow__step" style={{ '--i': i }}>
              <span className="flow__chip">{step}</span>
              {i < block.steps.length - 1 && (
                <span className="flow__arrow" aria-hidden="true">
                  <Icon name="arrowRight" size={14} />
                </span>
              )}
            </li>
          ))}
        </ol>
      );
    case 'state':
      return <StatusFlowDiagram />;
    case 'endpoints':
      return (
        <div className="endpoints">
          {block.items.map((ep) => (
            <div className="endpoint" key={`${ep.method} ${ep.path}`}>
              <span className={`method method--${ep.method.toLowerCase()}`}>{ep.method}</span>
              <code className="endpoint__path">{ep.path}</code>
              <span className="endpoint__file">
                <Icon name="file" size={14} /> {ep.file}
              </span>
              <p className="endpoint__notes">{renderInline(ep.notes)}</p>
            </div>
          ))}
        </div>
      );
    case 'workflow':
      return (
        <div className="workflow-grid">
          {block.items.map((wf, i) => (
            <article className="workflow-card glass" key={wf.title} style={{ '--i': i }}>
              <header className="workflow-card__head">
                <span className="workflow-card__icon">
                  <Icon name={wf.icon} size={20} />
                </span>
                <h4>{wf.title}</h4>
                <span className="workflow-card__num">{String(i + 1).padStart(2, '0')}</span>
              </header>
              <dl className="workflow-card__fields">
                {wf.fields.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{renderInline(value)}</dd>
                  </div>
                ))}
              </dl>
            </article>
          ))}
        </div>
      );
    case 'cards':
      return (
        <div className="mini-cards">
          {block.items.map((card) => (
            <div className="mini-card glass" key={card.title}>
              <span className="mini-card__icon">
                <Icon name={card.icon} size={18} />
              </span>
              <h4 className="mini-card__title">{card.title}</h4>
              <p className="mini-card__text">{renderInline(card.text)}</p>
            </div>
          ))}
        </div>
      );
    default:
      return null;
  }
}

/** One documentation section rendered from data/content.js blocks. */
export default function DocsSection({ section }) {
  return (
    <RevealOnScroll as="section" variant="fade-up" className="doc-section" id={section.id} aria-labelledby={`${section.id}-title`} threshold={0.05}>
      <header className="doc-section__header">
        <span className="doc-section__icon">
          <Icon name={section.icon} size={20} />
        </span>
        <div>
          <h2 id={`${section.id}-title`} className="doc-section__title">
            {section.title}
            <Link to={`/docs#${section.id}`} className="doc-section__anchor" aria-label={`Link to ${section.title}`}>
              #
            </Link>
          </h2>
          {section.summary && <p className="doc-section__summary">{section.summary}</p>}
        </div>
      </header>
      <div className="doc-section__body">
        {section.blocks.map((block, i) => (
          <Block key={`${block.type}-${i}`} block={block} />
        ))}
      </div>
    </RevealOnScroll>
  );
}
