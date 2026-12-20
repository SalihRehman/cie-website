import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { del, get, post } from '../api/client';
import useToast from '../hooks/useToast';
import usePolling from '../hooks/usePolling';
import BrandShell from '../components/BrandShell';
import { Icon } from '../components/Icon';
import Modal from '../components/Modal';
import Skeleton from '../components/Skeleton';
import StatusBadge from '../components/StatusBadge';
import { platformLabel, score, timeAgo } from '../utils/format';

const PLATFORMS = ['linkedin', 'x', 'facebook', 'instagram'];

function SourcesView({ brand, reloadBrand }) {
  const toast = useToast();
  const [sources, setSources] = useState(null);
  const [items, setItems] = useState(null);
  const [form, setForm] = useState({ type: 'rss', url: '', name: '' });
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState({}); // { [key]: true }
  const [filter, setFilter] = useState('ALL');
  const [generateFor, setGenerateFor] = useState(null);
  const [platforms, setPlatforms] = useState(['linkedin', 'x']);
  const [mediaUrl, setMediaUrl] = useState('');

  const load = useCallback(async () => {
    try {
      const [s, i] = await Promise.all([get(`/api/brands/${brand.id}/sources`), get(`/api/brands/${brand.id}/source-items`)]);
      setSources(s.data);
      setItems(i.data);
    } catch (err) {
      toast.error('Could not load sources', err.message);
    }
  }, [brand.id, toast]);

  useEffect(() => {
    load();
  }, [load]);
  usePolling(load, 15000);

  const setFlag = (key, value) => setBusy((b) => ({ ...b, [key]: value }));

  const addSource = async (e) => {
    e.preventDefault();
    setAdding(true);
    try {
      const res = await post(`/api/brands/${brand.id}/sources`, form);
      toast.success('Source added', 'Fetching it now…');
      setForm({ type: 'rss', url: '', name: '' });
      await fetchSource(res.data);
    } catch (err) {
      toast.error('Could not add source', err.message);
    } finally {
      setAdding(false);
    }
  };

  const fetchSource = async (source) => {
    setFlag(`fetch-${source.id}`, true);
    try {
      const res = await post(`/api/sources/${source.id}/fetch`);
      toast.success(`Fetched ${source.name || 'source'}`, `${res.data.inserted} new of ${res.data.found} found`);
      await load();
      reloadBrand();
    } catch (err) {
      toast.error('Fetch failed', err.message);
      load();
    } finally {
      setFlag(`fetch-${source.id}`, false);
    }
  };

  const removeSource = async (source) => {
    // eslint-disable-next-line no-alert
    if (!window.confirm(`Remove source "${source.name || source.url}"? Fetched items are kept.`)) return;
    try {
      await del(`/api/sources/${source.id}`);
      load();
    } catch (err) {
      toast.error('Could not remove source', err.message);
    }
  };

  const classify = async (item) => {
    setFlag(`item-${item.id}`, true);
    try {
      const res = await post(`/api/source-items/${item.id}/classify`);
      const c = res.classification;
      if (c.review_reason) toast.warning(`Classified with fallback: ${c.category}`, c.review_reason);
      else toast.success(`Classified: ${c.category}`, `Relevance ${score(c.relevance_score)} · ${c.provider}`);
      load();
    } catch (err) {
      toast.error('Classification failed', err.message);
    } finally {
      setFlag(`item-${item.id}`, false);
    }
  };

  const generate = async () => {
    const item = generateFor;
    setGenerateFor(null);
    setFlag(`item-${item.id}`, true);
    toast.info('Generating drafts…', `${platforms.map(platformLabel).join(', ')}. This can take a few seconds per platform.`);
    try {
      const res = await post(`/api/source-items/${item.id}/generate`, {
        platforms,
        media_url: mediaUrl.trim() || undefined,
      });
      const review = res.data.filter((d) => d.status === 'NEEDS_REVIEW').length;
      toast.success(
        `${res.data.length} draft${res.data.length === 1 ? '' : 's'} ready`,
        review ? `${review} flagged for review. Open the Review tab.` : 'All passed QC. Open the Review tab to approve.'
      );
      load();
      reloadBrand();
    } catch (err) {
      toast.error('Generation failed', err.message);
    } finally {
      setFlag(`item-${item.id}`, false);
    }
  };

  const counts = (items || []).reduce(
    (acc, i) => ({ ...acc, ALL: acc.ALL + 1, [i.status]: (acc[i.status] || 0) + 1 }),
    { ALL: 0, NEW: 0, CLASSIFIED: 0, GENERATED: 0, APPROVED: 0 }
  );
  const visible = (items || []).filter((i) => filter === 'ALL' || i.status === filter);

  return (
    <>
      <div className="app-grid-2 app-grid-2--sources">
        <section className="glass app-panel" aria-labelledby="sources-title">
          <h2 id="sources-title" className="demo-section-title">
            <Icon name="rss" size={18} /> Monitored sources
          </h2>
          <form className="app-form app-form--inline" onSubmit={addSource}>
            <label className="field field--narrow">
              <span className="field__label">Type</span>
              <select className="select" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                <option value="rss">RSS / Atom</option>
                <option value="html">Web page</option>
              </select>
            </label>
            <label className="field field--grow">
              <span className="field__label">URL</span>
              <input
                className="input"
                type="url"
                required
                placeholder="https://example.com/feed.xml"
                value={form.url}
                onChange={(e) => setForm({ ...form, url: e.target.value })}
              />
            </label>
            <label className="field">
              <span className="field__label">Name (optional)</span>
              <input className="input" value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <button type="submit" className="btn btn--primary" disabled={adding || !form.url}>
              <Icon name="plus" size={16} /> {adding ? 'Adding…' : 'Add & fetch'}
            </button>
          </form>

          {!sources && <Skeleton height={60} />}
          {sources && sources.length === 0 && <p className="app-muted">No sources yet. Add an RSS feed or a web page to start monitoring.</p>}
          <ul className="source-list">
            {(sources || []).map((s) => (
              <li key={s.id} className="source-list__item">
                <span className="source-list__type">{s.type.toUpperCase()}</span>
                <div className="source-list__main">
                  <span className="source-list__name">{s.name || s.url}</span>
                  <a className="source-list__url" href={s.url} target="_blank" rel="noopener noreferrer">
                    {s.url}
                  </a>
                  <span className={`source-list__meta${s.last_error ? ' is-error' : ''}`}>
                    {s.last_error ? `Last fetch failed: ${s.last_error}` : s.last_fetched_at ? `Fetched ${timeAgo(s.last_fetched_at)} · ${s.item_count} items` : 'Never fetched'}
                  </span>
                </div>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => fetchSource(s)} disabled={busy[`fetch-${s.id}`]}>
                  <Icon name="refresh" size={14} className={busy[`fetch-${s.id}`] ? 'spin' : ''} /> Fetch now
                </button>
                <button type="button" className="icon-btn icon-btn--danger" onClick={() => removeSource(s)} aria-label={`Remove ${s.name || s.url}`}>
                  <Icon name="trash" size={16} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section aria-labelledby="items-title" className="app-section">
        <div className="demo-items__head">
          <h2 id="items-title" className="demo-section-title">
            <Icon name="inbox" size={18} /> Source items
          </h2>
          <Link className="btn btn--ghost btn--sm" to={`/brands/${brand.id}/review`}>
            Go to review <Icon name="arrowRight" size={14} />
          </Link>
        </div>
        <div className="filter-tabs" role="group" aria-label="Filter by status">
          {['ALL', 'NEW', 'CLASSIFIED', 'GENERATED', 'APPROVED'].map((f) => (
            <button key={f} type="button" className={`filter-tab${filter === f ? ' is-active' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f === 'ALL' ? 'All' : f.charAt(0) + f.slice(1).toLowerCase()}
              <span className="filter-tab__count">{counts[f] || 0}</span>
            </button>
          ))}
        </div>

        {!items && (
          <div className="app-stack">
            <Skeleton height={110} />
            <Skeleton height={110} />
          </div>
        )}
        {items && visible.length === 0 && (
          <div className="app-empty glass">
            <Icon name="inbox" size={28} />
            <p>{items.length ? 'No items with this status.' : 'Items appear here after a source is fetched.'}</p>
          </div>
        )}
        <div className="item-grid">
          {visible.map((item) => {
            const working = busy[`item-${item.id}`];
            return (
              <article key={item.id} className="item-card glass">
                <header className="item-card__head">
                  <StatusBadge status={item.status} size="sm" />
                  <span className="item-card__meta">
                    {item.source_name} · {timeAgo(item.created_at)}
                  </span>
                </header>
                <h3 className="item-card__title">
                  <a href={item.url} target="_blank" rel="noopener noreferrer">
                    {item.title}
                  </a>
                </h3>
                <p className="item-card__excerpt">{item.content.slice(0, 220)}{item.content.length > 220 ? '…' : ''}</p>
                {item.category && (
                  <div className="item-card__classification">
                    <span className="chip chip--category">{item.category}</span>
                    <span className="item-card__meta">
                      Relevance {score(item.relevance_score)} · {item.ai_provider || 'simulated'}
                    </span>
                  </div>
                )}
                {item.relevance_reason && <p className="item-card__reason">{item.relevance_reason}</p>}
                {item.needs_review_reason && (
                  <p className="publish-status__error">
                    <Icon name="alert" size={14} /> {item.needs_review_reason}
                  </p>
                )}
                {item.generated_contents.length > 0 && (
                  <p className="item-card__meta">
                    Drafts: {item.generated_contents.map((g) => `${platformLabel(g.platform)} (${g.status.toLowerCase().replace('_', ' ')})`).join(', ')}
                  </p>
                )}
                <div className="item-card__actions">
                  {item.status === 'NEW' ? (
                    <button type="button" className="btn btn--accent btn--sm" onClick={() => classify(item)} disabled={working}>
                      <Icon name="tag" size={14} /> {working ? 'Classifying…' : 'Classify'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      onClick={() => {
                        setMediaUrl('');
                        setGenerateFor(item);
                      }}
                      disabled={working}
                    >
                      <Icon name="sparkles" size={14} /> {working ? 'Generating…' : 'Generate drafts'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <Modal
        open={Boolean(generateFor)}
        onClose={() => setGenerateFor(null)}
        title="Generate drafts"
        subtitle={generateFor ? generateFor.title : ''}
        footer={
          <>
            <button type="button" className="btn btn--ghost" onClick={() => setGenerateFor(null)}>
              Cancel
            </button>
            <button type="button" className="btn btn--primary" onClick={generate} disabled={!platforms.length}>
              <Icon name="sparkles" size={16} /> Generate {platforms.length} draft{platforms.length === 1 ? '' : 's'}
            </button>
          </>
        }
      >
        <fieldset className="platform-picker">
          <legend className="field__label">Platforms</legend>
          {PLATFORMS.map((p) => (
            <label key={p} className={`platform-picker__option${platforms.includes(p) ? ' is-checked' : ''}`}>
              <input
                type="checkbox"
                checked={platforms.includes(p)}
                onChange={(e) => setPlatforms(e.target.checked ? [...platforms, p] : platforms.filter((x) => x !== p))}
              />
              {platformLabel(p)}
            </label>
          ))}
        </fieldset>
        <label className="field">
          <span className="field__label">Image URL (required for Instagram)</span>
          <input
            className="input"
            type="url"
            placeholder="https://… public JPEG"
            value={mediaUrl}
            onChange={(e) => setMediaUrl(e.target.value)}
          />
          <span className="field__hint">You can also add or change it later on the Review page.</span>
        </label>
      </Modal>
    </>
  );
}

export default function SourcesPage() {
  return (
    <BrandShell title="Sources" subtitle="Monitor feeds and pages, classify items with AI and generate platform drafts.">
      {(brand, reloadBrand) => <SourcesView brand={brand} reloadBrand={reloadBrand} />}
    </BrandShell>
  );
}
