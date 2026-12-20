import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import EventFeed from '../components/EventFeed';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { SkeletonCard } from '../components/Skeleton';
import CodeBlock from '../components/CodeBlock';
import { Icon } from '../components/Icon';
import { PosterThumb, posterSrc } from '../components/PosterPanel';
import useToast from '../hooks/useToast';
import { apiRequest } from '../utils/api';
import { PLATFORM_LABELS, platformLabel, score, timeAgo } from '../utils/format';

const STAGES = ['NEW', 'CLASSIFIED', 'GENERATED', 'APPROVED'];
const FILTERS = ['ALL', ...STAGES];
const PLATFORM_OPTIONS = Object.entries(PLATFORM_LABELS);
const POLL_MS = 5000;
const X_LIMIT = 280;

const pendingDrafts = (item) =>
  item.generated_contents.filter((g) => g.status === 'DRAFT' || g.status === 'NEEDS_REVIEW');

/** Four-dot progress indicator for a source item's stage. */
function StageTrack({ status }) {
  const index = STAGES.indexOf(status);
  return (
    <ol className="stage-track" aria-label={`Pipeline stage: ${status}`}>
      {STAGES.map((stage, i) => (
        <li key={stage} className={`stage-track__step${i <= index ? ' is-done' : ''}${i === index ? ' is-current' : ''}`}>
          <span className="stage-track__dot" aria-hidden="true" />
          <span className="stage-track__label">{stage.toLowerCase()}</span>
        </li>
      ))}
    </ol>
  );
}

function RelevanceMeter({ value }) {
  if (value === null || value === undefined) return null;
  const pct = Math.round(Number(value) * 100);
  return (
    <span className="relevance" title={`Relevance ${score(value)}`}>
      <span className="relevance__track" aria-hidden="true">
        <span className="relevance__fill" style={{ width: `${pct}%` }} />
      </span>
      <span className="relevance__value">{score(value)}</span>
    </span>
  );
}

export default function DemoPage() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [health, setHealth] = useState({ status: 'CHECKING' });
  const [busy, setBusy] = useState({});
  const [filter, setFilter] = useState('ALL');
  const [platforms, setPlatforms] = useState({});
  const [selectedId, setSelectedId] = useState(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    document.title = 'Pipeline Simulator · Demo · CIE';
    return () => {
      mounted.current = false;
    };
  }, []);

  const loadEvents = useCallback(async () => {
    const res = await apiRequest('/api/pipeline-events?limit=40');
    if (mounted.current) setEvents(res.data);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [itemsRes, eventsRes] = await Promise.all([
        apiRequest('/api/source-items'),
        apiRequest('/api/pipeline-events?limit=40'),
      ]);
      if (!mounted.current) return;
      setItems(itemsRes.data);
      setEvents(eventsRes.data);
      setError(null);
    } catch (err) {
      if (mounted.current) setError(err.message);
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  const checkHealth = useCallback(async () => {
    try {
      const res = await apiRequest('/api/health');
      // The API's own `status` field ("ok") must not override our UI state.
      if (mounted.current) setHealth({ ...res, apiStatus: res.status, status: 'ONLINE' });
    } catch (err) {
      if (mounted.current) setHealth({ status: 'OFFLINE', error: err.message });
    }
  }, []);

  // Initial load.
  useEffect(() => {
    loadAll();
    checkHealth();
  }, [loadAll, checkHealth]);

  // Poll the event feed while the tab is visible.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !error) {
        loadEvents().catch(() => {});
      }
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [loadEvents, error]);

  /** Run an API action with a busy flag, then refresh items + events. */
  const runAction = async (key, fn) => {
    setBusy((b) => ({ ...b, [key]: true }));
    try {
      await fn();
      await loadAll();
    } catch (err) {
      toast.error('Action failed', err.message);
    } finally {
      if (mounted.current) setBusy((b) => ({ ...b, [key]: false }));
    }
  };

  const classify = (item) =>
    runAction(`classify-${item.id}`, async () => {
      const res = await apiRequest(`/api/source-items/${item.id}/classify`, { method: 'POST' });
      const c = res.classification;
      toast.success(
        'Classified',
        `“${item.title.slice(0, 48)}…” → ${c.category} · relevance ${score(c.relevance_score)}`
      );
    });

  const generate = (item) => {
    const platform = platforms[item.id] || 'linkedin';
    return runAction(`generate-${item.id}`, async () => {
      const res = await apiRequest(`/api/source-items/${item.id}/generate`, {
        method: 'POST',
        body: { platform },
      });
      const posterNote = res.data && res.data.poster_url ? ' Poster created.' : '';
      if (res.qc.passed) {
        toast.success('Draft generated', `${platformLabel(platform)} draft passed QC (${score(res.qc.score)}).${posterNote}`);
      } else {
        const failed = res.qc.checks.filter((c) => !c.passed).map((c) => c.label).join(', ');
        toast.warning('QC flagged the draft', `Moved to NEEDS_REVIEW: ${failed}.`);
      }
    });
  };

  const approve = (content) =>
    runAction(`approve-${content.id}`, async () => {
      await apiRequest(`/api/generated-contents/${content.id}/approve`, { method: 'POST' });
      toast.success('Approved', `${platformLabel(content.platform)} content #${content.id} is approved.`);
    });

  const counts = useMemo(() => {
    const c = { ALL: items.length };
    STAGES.forEach((s) => {
      c[s] = items.filter((i) => i.status === s).length;
    });
    c.drafts = items.reduce((n, i) => n + i.generated_contents.length, 0);
    c.review = items.reduce((n, i) => n + i.generated_contents.filter((g) => g.status === 'NEEDS_REVIEW').length, 0);
    return c;
  }, [items]);

  const visible = filter === 'ALL' ? items : items.filter((i) => i.status === filter);
  const selected = items.find((i) => i.id === selectedId) || null;
  const closeModal = useCallback(() => setSelectedId(null), []);

  const healthLabel =
    health.status === 'ONLINE' ? 'API + PostgreSQL online' : health.status === 'OFFLINE' ? 'API offline' : 'Checking API…';

  return (
    <div className="demo-page">
      <section className="demo-hero">
        <div className="container">
          <div className="demo-hero__top">
            <p className="eyebrow">Interactive demo</p>
            <StatusBadge status={health.status} label={healthLabel} />
          </div>
          <h1 className="demo-hero__title">
            Pipeline <span className="gradient-text">Simulator</span>
          </h1>
          <p className="demo-hero__text">
            Move real rows through the CIE pipeline. Classify a source item, generate a platform draft, then approve
            it. Every action writes to PostgreSQL through the Node API and shows up in the live event feed.
          </p>

          <div className="demo-banner" role="note">
            <span className="demo-banner__icon">
              <Icon name="info" size={18} />
            </span>
            {health.demo_ai && health.demo_ai.live ? (
              <p>
                <strong>Demo — live AI ({health.demo_ai.provider}).</strong> Classification, relevance, drafts and QC on this
                page are real calls to {health.demo_ai.provider}. Nothing is published from the demo. CIE rules still apply:
                failed QC moves content to <code>NEEDS_REVIEW</code>, Instagram requires media, and X drafts stay within 280
                characters. <Link to="/register">Create an account</Link> to connect real social accounts and publish.
              </p>
            ) : (
              <p>
                <strong>Demo — simulated AI.</strong> No AI provider is called. Classification, generation and QC are
                deterministic simulations in the Node API that follow CIE rules: failed QC moves content to{' '}
                <code>NEEDS_REVIEW</code>, Instagram requires media, and X drafts stay within 280 characters.{' '}
                <Link to="/register">Create an account</Link> for real AI and publishing.
              </p>
            )}
          </div>

          <dl className="demo-stats">
            <div className="demo-stat glass">
              <dt>Source items</dt>
              <dd>{loading ? '—' : counts.ALL}</dd>
            </div>
            <div className="demo-stat glass">
              <dt>Awaiting classification</dt>
              <dd>{loading ? '—' : counts.NEW}</dd>
            </div>
            <div className="demo-stat glass">
              <dt>Generated drafts</dt>
              <dd>{loading ? '—' : counts.drafts}</dd>
            </div>
            <div className="demo-stat glass">
              <dt>Needs review</dt>
              <dd className={counts.review ? 'is-warning' : ''}>{loading ? '—' : counts.review}</dd>
            </div>
          </dl>
        </div>
      </section>

      <div className="container demo-layout">
        <section className="demo-items" aria-labelledby="items-title">
          <div className="demo-items__head">
            <h2 id="items-title" className="demo-section-title">
              <Icon name="inbox" size={20} /> Source items
            </h2>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => runAction('refresh', async () => {})} disabled={busy.refresh}>
              <Icon name="refresh" size={16} className={busy.refresh ? 'spin' : ''} /> Refresh
            </button>
          </div>

          <div className="filter-tabs" role="group" aria-label="Filter by status">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                className={`filter-tab${filter === f ? ' is-active' : ''}`}
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
              >
                {f === 'ALL' ? 'All' : f.charAt(0) + f.slice(1).toLowerCase()}
                <span className="filter-tab__count">{loading ? '·' : counts[f]}</span>
              </button>
            ))}
          </div>

          {loading && (
            <div className="item-grid" aria-busy="true" aria-label="Loading source items">
              {Array.from({ length: 4 }, (_, i) => (
                <SkeletonCard key={i} />
              ))}
            </div>
          )}

          {!loading && error && (
            <div className="demo-error glass" role="alert">
              <span className="demo-error__icon">
                <Icon name="alert" size={24} />
              </span>
              <h3>Can’t reach the demo API</h3>
              <p>{error}</p>
              <p>Start PostgreSQL, then from the project root run:</p>
              <CodeBlock lang="bash" title="Start the backend" code={'npm run db:setup   # create + seed tables\nnpm run dev        # API on :4000, client on :3000'} />
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => {
                  setLoading(true);
                  loadAll();
                  checkHealth();
                }}
              >
                <Icon name="refresh" size={16} /> Retry
              </button>
            </div>
          )}

          {!loading && !error && visible.length === 0 && (
            <p className="demo-empty glass">No source items with status {filter}.</p>
          )}

          {!loading && !error && visible.length > 0 && (
            <div className="item-grid">
              {visible.map((item, i) => {
                const drafts = pendingDrafts(item);
                const platform = platforms[item.id] || 'linkedin';
                return (
                  <article className="item-card glass" key={item.id} style={{ '--i': i }} aria-labelledby={`item-${item.id}-title`}>
                    <header className="item-card__head">
                      <StatusBadge status={item.status} size="sm" />
                      <span className="item-card__meta">
                        #{item.id} · {item.source_name} · {timeAgo(item.created_at)}
                      </span>
                    </header>

                    <h3 className="item-card__title" id={`item-${item.id}-title`}>
                      {item.title}
                    </h3>
                    <p className="item-card__excerpt">{item.content}</p>

                    <StageTrack status={item.status} />

                    {item.category && (
                      <div className="item-card__classification">
                        <span className="chip chip--category">
                          <Icon name="tag" size={13} /> {item.category}
                        </span>
                        <RelevanceMeter value={item.relevance_score} />
                      </div>
                    )}

                    {(() => {
                      const latest = [...item.generated_contents].reverse().find((g) => posterSrc(g));
                      return latest ? (
                        <PosterThumb
                          content={latest}
                          className="item-card__poster"
                          title={`${platformLabel(latest.platform)} poster`}
                          onClick={() => setSelectedId(item.id)}
                        />
                      ) : null;
                    })()}

                    {item.generated_contents.length > 0 && (
                      <ul className="item-card__drafts" aria-label="Generated drafts">
                        {item.generated_contents.map((g) => (
                          <li key={g.id}>
                            <span className="item-card__platform">{platformLabel(g.platform)}</span>
                            <StatusBadge status={g.status} size="sm" />
                          </li>
                        ))}
                      </ul>
                    )}

                    <footer className="item-card__actions">
                      {item.status === 'NEW' && (
                        <button
                          type="button"
                          className="btn btn--primary btn--sm"
                          onClick={() => classify(item)}
                          disabled={busy[`classify-${item.id}`]}
                        >
                          <Icon name="tag" size={15} className={busy[`classify-${item.id}`] ? 'spin' : ''} />
                          {busy[`classify-${item.id}`] ? 'Classifying…' : 'Classify'}
                        </button>
                      )}

                      {item.status !== 'NEW' && (
                        <div className="generate-control">
                          <label className="sr-only" htmlFor={`platform-${item.id}`}>
                            Platform for item {item.id}
                          </label>
                          <select
                            id={`platform-${item.id}`}
                            className="select"
                            value={platform}
                            onChange={(e) => setPlatforms((p) => ({ ...p, [item.id]: e.target.value }))}
                          >
                            {PLATFORM_OPTIONS.map(([value, label]) => (
                              <option key={value} value={value}>
                                {label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="btn btn--accent btn--sm"
                            onClick={() => generate(item)}
                            disabled={busy[`generate-${item.id}`]}
                          >
                            <Icon name="sparkles" size={15} className={busy[`generate-${item.id}`] ? 'spin' : ''} />
                            {busy[`generate-${item.id}`] ? 'Generating…' : 'Generate'}
                          </button>
                        </div>
                      )}

                      {drafts.length > 0 && (
                        <button
                          type="button"
                          className="btn btn--success btn--sm"
                          onClick={() => approve(drafts[0])}
                          disabled={busy[`approve-${drafts[0].id}`]}
                          title={`Approve ${platformLabel(drafts[0].platform)} draft #${drafts[0].id}`}
                        >
                          <Icon name="checkCircle" size={15} />
                          {busy[`approve-${drafts[0].id}`] ? 'Approving…' : 'Approve'}
                        </button>
                      )}

                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSelectedId(item.id)}>
                        <Icon name="eye" size={15} /> Details
                      </button>
                    </footer>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <aside className="demo-feed glass" aria-labelledby="feed-title">
          <div className="demo-feed__head">
            <h2 id="feed-title" className="demo-section-title">
              <Icon name="activity" size={20} /> Live event feed
            </h2>
            <StatusBadge status={error ? 'OFFLINE' : 'LIVE'} label={error ? 'Paused' : `Polling ${POLL_MS / 1000}s`} size="sm" />
          </div>
          <p className="demo-feed__sub">
            From the <code>pipeline_events</code> table, newest first.
          </p>
          <div className="demo-feed__list">
            <EventFeed events={events} loading={loading} error={error} />
          </div>
        </aside>
      </div>

      <Modal
        open={!!selected}
        onClose={closeModal}
        variant="drawer"
        title={selected ? selected.title : ''}
        subtitle={selected ? `Source item #${selected.id} · ${selected.source_name}` : ''}
        footer={
          selected && (
            <Link to="/docs#status-flow" className="btn btn--ghost btn--sm" onClick={closeModal}>
              <Icon name="book" size={15} /> How statuses work
            </Link>
          )
        }
      >
        {selected && (
          <div className="detail">
            <div className="detail__row">
              <StatusBadge status={selected.status} />
              {selected.category && <span className="chip chip--category">{selected.category}</span>}
              <RelevanceMeter value={selected.relevance_score} />
            </div>
            <StageTrack status={selected.status} />

            <h3 className="detail__heading">Extracted content</h3>
            <p className="detail__content">{selected.content}</p>
            <a className="detail__link" href={selected.url} target="_blank" rel="noopener noreferrer">
              <Icon name="external" size={14} /> {selected.url}
            </a>

            <h3 className="detail__heading">
              Generated drafts <span className="detail__count">{selected.generated_contents.length}</span>
            </h3>
            {selected.generated_contents.length === 0 && (
              <p className="detail__empty">
                {selected.status === 'NEW'
                  ? 'Classify this item first, then generate a draft.'
                  : 'No drafts yet. Pick a platform and click Generate.'}
              </p>
            )}
            {selected.generated_contents.map((g) => {
              const canApprove = g.status === 'DRAFT' || g.status === 'NEEDS_REVIEW';
              return (
                <article className="draft glass" key={g.id}>
                  <header className="draft__head">
                    <span className="draft__platform">{platformLabel(g.platform)}</span>
                    <StatusBadge status={g.status} size="sm" />
                    <span className={`draft__qc${g.qc_passed ? ' is-pass' : ' is-fail'}`}>
                      QC {score(g.qc_score)} · {g.qc_passed ? 'pass' : 'flagged'}
                    </span>
                  </header>
                  <p className="draft__body">{g.body}</p>
                  {posterSrc(g) && (
                    <div className="draft__poster">
                      <PosterThumb content={g} title={`${platformLabel(g.platform)} poster`} />
                      <a className="btn btn--ghost btn--sm" href={posterSrc(g, { download: true })} download={`cie-poster-${g.id}.png`}>
                        <Icon name="download" size={14} /> Download poster
                      </a>
                    </div>
                  )}
                  <footer className="draft__foot">
                    <span className={g.platform === 'x' && g.body.length > X_LIMIT ? 'is-over' : ''}>
                      {g.body.length}
                      {g.platform === 'x' ? ` / ${X_LIMIT}` : ''} chars · {timeAgo(g.created_at)}
                    </span>
                    {canApprove && (
                      <button
                        type="button"
                        className="btn btn--success btn--sm"
                        onClick={() => approve(g)}
                        disabled={busy[`approve-${g.id}`]}
                      >
                        <Icon name="checkCircle" size={15} />
                        {busy[`approve-${g.id}`] ? 'Approving…' : 'Approve'}
                      </button>
                    )}
                  </footer>
                </article>
              );
            })}
          </div>
        )}
      </Modal>
    </div>
  );
}
