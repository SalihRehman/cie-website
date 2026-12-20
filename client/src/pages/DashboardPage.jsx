import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { del, get, patch, post } from '../api/client';
import useAuth from '../hooks/useAuth';
import useToast from '../hooks/useToast';
import usePolling from '../hooks/usePolling';
import { Icon, PlatformMark } from '../components/Icon';
import Modal from '../components/Modal';
import Skeleton from '../components/Skeleton';
import PublishStatus from '../components/PublishStatus';
import { platformLabel, timeAgo } from '../utils/format';

const EMPTY_FORM = { name: '', tone: '', audience: '', ai_provider: '' };

function BrandForm({ form, setForm, providers }) {
  return (
    <div className="app-form">
      <label className="field">
        <span className="field__label">Brand name</span>
        <input className="input" value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
      </label>
      <label className="field">
        <span className="field__label">Tone of voice</span>
        <textarea
          className="input textarea"
          rows={2}
          placeholder="e.g. Confident, practical, no hype"
          value={form.tone}
          onChange={(e) => setForm({ ...form, tone: e.target.value })}
        />
      </label>
      <label className="field">
        <span className="field__label">Audience</span>
        <textarea
          className="input textarea"
          rows={2}
          placeholder="e.g. B2B marketing leaders at SaaS companies"
          value={form.audience}
          onChange={(e) => setForm({ ...form, audience: e.target.value })}
        />
      </label>
      <label className="field">
        <span className="field__label">AI provider</span>
        <select className="select" value={form.ai_provider || ''} onChange={(e) => setForm({ ...form, ai_provider: e.target.value })}>
          <option value="">Server default{providers ? ` (${providers.default})` : ''}</option>
          {(providers ? providers.providers : []).map((p) => (
            <option key={p.name} value={p.name} disabled={!p.configured}>
              {p.label}
              {p.name !== 'simulated' ? ` · ${p.model}` : ''}
              {p.configured ? '' : ' (API key not set)'}
            </option>
          ))}
        </select>
        <span className="field__hint">Used for classification, relevance, drafts and QC of this brand’s content.</span>
      </label>
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [brands, setBrands] = useState(null);
  const [jobs, setJobs] = useState(null);
  const [providers, setProviders] = useState(null);
  const [error, setError] = useState(null);
  const [modal, setModal] = useState(null); // { mode: 'create'|'edit', brand? }
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [b, j] = await Promise.all([get('/api/brands'), get('/api/publish-jobs')]);
      setBrands(b.data);
      setJobs(j.data.slice(0, 8));
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
    get('/api/ai/providers').then(setProviders).catch(() => {});
  }, [load]);
  usePolling(load, 10000);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setModal({ mode: 'create' });
  };
  const openEdit = (brand) => {
    setForm({ name: brand.name, tone: brand.tone, audience: brand.audience, ai_provider: brand.ai_provider || '' });
    setModal({ mode: 'edit', brand });
  };

  const save = async () => {
    setSaving(true);
    try {
      const body = { ...form, ai_provider: form.ai_provider || null };
      if (modal.mode === 'create') {
        await post('/api/brands', body);
        toast.success('Brand created', form.name);
      } else {
        await patch(`/api/brands/${modal.brand.id}`, body);
        toast.success('Brand updated', form.name);
      }
      setModal(null);
      load();
    } catch (err) {
      toast.error('Could not save brand', err.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (brand) => {
    // eslint-disable-next-line no-alert
    if (!window.confirm(`Delete "${brand.name}" with all its sources, drafts and connections? This cannot be undone.`)) return;
    try {
      await del(`/api/brands/${brand.id}`);
      toast.success('Brand deleted', brand.name);
      setModal(null);
      load();
    } catch (err) {
      toast.error('Could not delete brand', err.message);
    }
  };

  const published = jobs ? jobs.filter((j) => j.status === 'PUBLISHED').length : 0;

  return (
    <div className="app-page container">
      <header className="app-header">
        <div>
          <p className="eyebrow">Dashboard</p>
          <h1 className="app-title">
            Your <span className="gradient-text">workspace</span>
          </h1>
          <p className="app-subtitle">
            {user ? `Signed in as ${user.email}. ` : ''}Your brands, their connected accounts and what was published recently.
          </p>
        </div>
        <div className="app-header__actions">
          <button type="button" className="btn btn--primary" onClick={openCreate}>
            <Icon name="plus" size={16} /> New brand
          </button>
        </div>
      </header>

      {error && (
        <div className="app-alert app-alert--error" role="alert">
          <Icon name="alert" size={18} /> {error}
        </div>
      )}

      <dl className="demo-stats app-stats">
        <div className="demo-stat glass">
          <dt>Brands</dt>
          <dd>{brands ? brands.length : '—'}</dd>
        </div>
        <div className="demo-stat glass">
          <dt>Connected accounts</dt>
          <dd>{brands ? brands.reduce((s, b) => s + b.connection_count, 0) : '—'}</dd>
        </div>
        <div className="demo-stat glass">
          <dt>Awaiting review</dt>
          <dd className={brands && brands.some((b) => b.review_count) ? 'is-warning' : ''}>
            {brands ? brands.reduce((s, b) => s + b.review_count, 0) : '—'}
          </dd>
        </div>
        <div className="demo-stat glass">
          <dt>Published (recent)</dt>
          <dd>{jobs ? published : '—'}</dd>
        </div>
      </dl>

      <div className="app-grid-2">
        <section aria-labelledby="brands-title">
          <h2 id="brands-title" className="demo-section-title">
            <Icon name="layers" size={18} /> Brands
          </h2>
          {!brands && (
            <div className="app-stack">
              <Skeleton height={150} />
              <Skeleton height={150} />
            </div>
          )}
          {brands && brands.length === 0 && (
            <div className="app-empty glass">
              <Icon name="sparkles" size={28} />
              <h3>Create your first brand</h3>
              <p>A brand holds its tone of voice, monitored sources, connected social accounts and review queue.</p>
              <button type="button" className="btn btn--primary" onClick={openCreate}>
                <Icon name="plus" size={16} /> New brand
              </button>
            </div>
          )}
          <div className="app-stack">
            {(brands || []).map((brand) => (
              <article key={brand.id} className="brand-card glass">
                <header className="brand-card__head">
                  <div>
                    <h3 className="brand-card__name">{brand.name}</h3>
                    <p className="brand-card__meta">
                      AI: {brand.ai_provider || `default (${providers ? providers.default : '…'})`}
                      {brand.tone ? ` · ${brand.tone}` : ''}
                    </p>
                  </div>
                  <button type="button" className="icon-btn" onClick={() => openEdit(brand)} aria-label={`Edit ${brand.name}`}>
                    <Icon name="settings" size={18} />
                  </button>
                </header>
                <dl className="brand-card__stats">
                  <div>
                    <dt>Sources</dt>
                    <dd>{brand.source_count}</dd>
                  </div>
                  <div>
                    <dt>Items</dt>
                    <dd>{brand.item_count}</dd>
                  </div>
                  <div>
                    <dt>To review</dt>
                    <dd className={brand.review_count ? 'is-warning' : ''}>{brand.review_count}</dd>
                  </div>
                  <div>
                    <dt>Published</dt>
                    <dd>{brand.published_count}</dd>
                  </div>
                  <div>
                    <dt>Accounts</dt>
                    <dd>{brand.connection_count}</dd>
                  </div>
                </dl>
                <div className="brand-card__actions">
                  <Link className="btn btn--ghost btn--sm" to={`/brands/${brand.id}/sources`}>
                    <Icon name="rss" size={14} /> Sources
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to={`/brands/${brand.id}/review`}>
                    <Icon name="checkCircle" size={14} /> Review
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to={`/brands/${brand.id}/connections`}>
                    <Icon name="link" size={14} /> Connections
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to={`/brands/${brand.id}/results`}>
                    <Icon name="send" size={14} /> Results
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>

        <aside className="app-side" aria-labelledby="recent-title">
          <section className="glass app-panel">
            <h2 id="recent-title" className="demo-section-title">
              <Icon name="activity" size={18} /> Recent publishing
            </h2>
            {!jobs && <Skeleton height={120} />}
            {jobs && jobs.length === 0 && <p className="app-muted">Nothing scheduled or published yet.</p>}
            <ul className="recent-list">
              {(jobs || []).map((job) => (
                <li key={job.id} className="recent-list__item">
                  <span className={`recent-list__mark recent-list__mark--${job.platform}`}>
                    <PlatformMark platform={job.platform === 'facebook' || job.platform === 'instagram' ? 'meta' : job.platform} size={16} />
                  </span>
                  <div className="recent-list__body">
                    <p className="recent-list__title">{job.source_title}</p>
                    <p className="recent-list__meta">
                      {platformLabel(job.platform)} · {job.account_name || 'removed account'} · {timeAgo(job.updated_at)}
                    </p>
                    <PublishStatus
                      compact
                      status={job.status}
                      scheduledAt={job.scheduled_at}
                      nextAttemptAt={job.next_attempt_at}
                      attempts={job.attempts}
                      maxAttempts={job.max_attempts}
                      error={job.last_error}
                      postUrl={job.post_url}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="glass app-panel">
            <h2 className="demo-section-title">
              <Icon name="cpu" size={18} /> AI providers
            </h2>
            {!providers && <Skeleton height={80} />}
            <ul className="provider-list">
              {(providers ? providers.providers : []).map((p) => (
                <li key={p.name}>
                  <span className={`provider-dot${p.configured ? ' is-on' : ''}`} aria-hidden="true" />
                  <span className="provider-list__name">{p.label}</span>
                  <span className="provider-list__model">{p.configured ? p.model : 'key not set'}</span>
                </li>
              ))}
            </ul>
            {providers && <p className="app-muted">Server default: {providers.default}. Public demo: {providers.demo}.</p>}
          </section>
        </aside>
      </div>

      <Modal
        open={Boolean(modal)}
        onClose={() => setModal(null)}
        title={modal && modal.mode === 'edit' ? 'Brand settings' : 'New brand'}
        subtitle="Tone and audience are sent to the AI with every draft."
        footer={
          <>
            {modal && modal.mode === 'edit' && (
              <button type="button" className="btn btn--ghost btn--danger" onClick={() => remove(modal.brand)}>
                <Icon name="trash" size={16} /> Delete
              </button>
            )}
            <button type="button" className="btn btn--ghost" onClick={() => setModal(null)}>
              Cancel
            </button>
            <button type="button" className="btn btn--primary" onClick={save} disabled={saving || !form.name.trim()}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          </>
        }
      >
        <BrandForm form={form} setForm={setForm} providers={providers} />
      </Modal>
    </div>
  );
}
