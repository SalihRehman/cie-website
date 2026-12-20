import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { get, patch, post } from '../api/client';
import useToast from '../hooks/useToast';
import usePolling from '../hooks/usePolling';
import BrandShell from '../components/BrandShell';
import { Icon, PlatformMark } from '../components/Icon';
import Modal from '../components/Modal';
import Skeleton from '../components/Skeleton';
import StatusBadge from '../components/StatusBadge';
import PublishStatus from '../components/PublishStatus';
import PosterPanel, { POSTER_TEMPLATES } from '../components/PosterPanel';
import { platformLabel, score } from '../utils/format';

const LIMITS = { linkedin: 3000, x: 280, facebook: 5000, instagram: 2200 };
const FILTERS = [
  { key: 'REVIEW', label: 'To review', statuses: ['DRAFT', 'NEEDS_REVIEW'] },
  { key: 'APPROVED', label: 'Approved', statuses: ['APPROVED'] },
  { key: 'SCHEDULED', label: 'Scheduled', statuses: ['SCHEDULED', 'PUBLISHING'] },
  { key: 'PUBLISHED', label: 'Published', statuses: ['PUBLISHED'] },
  { key: 'FAILED', label: 'Failed', statuses: ['FAILED'] },
  { key: 'REJECTED', label: 'Rejected', statuses: ['REJECTED'] },
  { key: 'ALL', label: 'All', statuses: null },
];

/** Same weighting as the server (URLs = 23, wide characters = 2) for X. */
function platformLength(platform, text) {
  if (platform !== 'x') return [...text].length;
  let length = 0;
  const rest = text.replace(/https?:\/\/[^\s]+/gi, () => {
    length += 23;
    return '';
  });
  for (const ch of rest) {
    const cp = ch.codePointAt(0);
    length += cp <= 4351 || (cp >= 8192 && cp <= 8205) || (cp >= 8208 && cp <= 8223) || (cp >= 8242 && cp <= 8247) ? 1 : 2;
  }
  return length;
}

function toLocalInput(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function DraftCard({ draft, connections, templates, onChanged }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(draft.body);
  const [media, setMedia] = useState(draft.media_url || '');
  const [busy, setBusy] = useState(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [when, setWhen] = useState(toLocalInput(new Date(Date.now() + 60 * 60 * 1000)));
  const [connectionId, setConnectionId] = useState('');

  useEffect(() => {
    if (!editing) {
      setBody(draft.body);
      setMedia(draft.media_url || '');
    }
  }, [draft.body, draft.media_url, editing]);

  const accounts = connections.filter((c) => c.platform === draft.platform);
  const limit = LIMITS[draft.platform];
  const length = platformLength(draft.platform, editing ? body : draft.body);
  const failedChecks = ((draft.qc_details && draft.qc_details.checks) || []).filter((c) => !c.passed);
  const needsMedia = draft.platform === 'instagram' && !draft.media_url && !/^https:\/\//i.test(draft.poster_url || '');
  const canPublish = ['APPROVED', 'FAILED'].includes(draft.status);
  const canReview = ['DRAFT', 'NEEDS_REVIEW'].includes(draft.status);
  const canEdit = ['DRAFT', 'NEEDS_REVIEW', 'APPROVED', 'FAILED'].includes(draft.status);

  const run = async (label, fn) => {
    setBusy(label);
    try {
      await fn();
    } finally {
      setBusy(null);
      onChanged();
    }
  };

  const save = () =>
    run('save', async () => {
      try {
        const res = await patch(`/api/generated-contents/${draft.id}`, { body, media_url: media.trim() || null });
        setEditing(false);
        toast.success('Draft saved', res.data.status === 'NEEDS_REVIEW' ? res.data.review_reason : 'Approve it again to publish.');
      } catch (err) {
        toast.error('Could not save', err.message);
      }
    });

  const approve = () =>
    run('approve', async () => {
      try {
        await post(`/api/generated-contents/${draft.id}/approve`);
        toast.success('Approved', `${platformLabel(draft.platform)} draft is ready to publish.`);
      } catch (err) {
        toast.error('Could not approve', err.message);
      }
    });

  const reject = () =>
    run('reject', async () => {
      try {
        await post(`/api/generated-contents/${draft.id}/reject`, { reason: 'Rejected in review' });
        toast.info('Rejected', 'The draft will not be published.');
      } catch (err) {
        toast.error('Could not reject', err.message);
      }
    });

  const publishNow = () =>
    run('publish', async () => {
      try {
        const res = await post(`/api/generated-contents/${draft.id}/publish-now`, connectionId ? { connection_id: Number(connectionId) } : {});
        const result = res.data && res.data.result;
        if (result && result.post_url) toast.success('Published', result.post_url);
        else toast.warning('Publishing pending', res.message || 'A retry has been scheduled.');
      } catch (err) {
        toast.error(`${platformLabel(draft.platform)} rejected the post`, err.message);
      }
    });

  const schedule = () =>
    run('schedule', async () => {
      try {
        const at = new Date(when);
        await post(`/api/generated-contents/${draft.id}/schedule`, {
          scheduled_at: at.toISOString(),
          ...(connectionId ? { connection_id: Number(connectionId) } : {}),
        });
        setScheduleOpen(false);
        toast.success('Scheduled', at.toLocaleString());
      } catch (err) {
        toast.error('Could not schedule', err.message);
      }
    });

  const cancel = () =>
    run('cancel', async () => {
      try {
        await post(`/api/publish-jobs/${draft.job_id}/cancel`);
        toast.info('Schedule cancelled', 'The draft is back in Approved.');
      } catch (err) {
        toast.error('Could not cancel', err.message);
      }
    });

  return (
    <article className={`draft-card glass draft-card--${draft.platform}`}>
      <header className="draft-card__head">
        <span className={`draft-card__platform draft-card__platform--${draft.platform}`}>
          <PlatformMark platform={draft.platform === 'facebook' || draft.platform === 'instagram' ? 'meta' : draft.platform} size={18} />
          {platformLabel(draft.platform)}
        </span>
        <StatusBadge status={draft.status} size="sm" />
      </header>

      <a className="draft-card__source" href={draft.source_url} target="_blank" rel="noopener noreferrer">
        {draft.source_title}
      </a>

      {editing ? (
        <div className="app-form">
          <label className="field">
            <span className="field__label">Post text</span>
            <textarea className="input textarea draft-card__editor" rows={draft.platform === 'x' ? 4 : 9} value={body} onChange={(e) => setBody(e.target.value)} />
          </label>
          {(draft.platform === 'instagram' || media) && (
            <label className="field">
              <span className="field__label">Image URL {draft.platform === 'instagram' ? '(required)' : '(optional)'}</span>
              <input className="input" type="url" placeholder="https://… public JPEG" value={media} onChange={(e) => setMedia(e.target.value)} />
            </label>
          )}
        </div>
      ) : (
        <p className="draft-card__body">{draft.body}</p>
      )}
      <PosterPanel draft={draft} templates={templates} onChanged={onChanged} />

      {!editing && draft.media_url && (
        <a className="draft-card__media" href={draft.media_url} target="_blank" rel="noopener noreferrer">
          <Icon name="link" size={14} /> {draft.media_url}
        </a>
      )}

      <div className="draft-card__meta">
        <span className={length > limit ? 'is-error' : ''}>
          {length}/{limit} chars
        </span>
        {draft.qc_score !== null && <span>QC {score(draft.qc_score)}</span>}
        {draft.ai_provider && <span>{draft.ai_provider}</span>}
      </div>

      {needsMedia && (
        <p className="publish-status__error">
          <Icon name="alert" size={14} /> Instagram downloads the image itself, so it needs a public https URL. Add an image URL in Edit,
          or run CIE on a public https address (APP_BASE_URL) so the poster can be used.
        </p>
      )}
      {draft.review_reason && draft.status !== 'PUBLISHED' && <p className="draft-card__reason">{draft.review_reason}</p>}
      {failedChecks.length > 0 && canReview && (
        <ul className="draft-card__checks">
          {failedChecks.map((c) => (
            <li key={c.id}>
              <Icon name="xCircle" size={14} /> {c.label}
              {c.note ? ` · ${c.note}` : ''}
            </li>
          ))}
        </ul>
      )}

      {draft.job_status && (
        <PublishStatus
          status={draft.job_status === 'CANCELLED' ? null : draft.job_status}
          scheduledAt={draft.scheduled_at}
          nextAttemptAt={draft.next_attempt_at}
          attempts={draft.attempts}
          error={draft.last_error}
          postUrl={draft.post_url}
        />
      )}

      {canPublish && accounts.length > 1 && (
        <label className="field">
          <span className="field__label">Account</span>
          <select className="select" value={connectionId} onChange={(e) => setConnectionId(e.target.value)}>
            <option value="">Most recent ({accounts[0].account_name})</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.account_name}
              </option>
            ))}
          </select>
        </label>
      )}
      {canPublish && accounts.length === 0 && (
        <p className="app-muted">
          No {platformLabel(draft.platform)} account connected. <Link to={`../connections`} relative="path">Connect one</Link> to publish.
        </p>
      )}

      <div className="draft-card__actions">
        {editing ? (
          <>
            <button type="button" className="btn btn--primary btn--sm" onClick={save} disabled={busy || !body.trim()}>
              {busy === 'save' ? 'Saving…' : 'Save'}
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditing(false)} disabled={Boolean(busy)}>
              Cancel
            </button>
          </>
        ) : (
          <>
            {canReview && (
              <button type="button" className="btn btn--success btn--sm" onClick={approve} disabled={Boolean(busy)}>
                <Icon name="check" size={14} /> {busy === 'approve' ? 'Approving…' : 'Approve'}
              </button>
            )}
            {canPublish && (
              <>
                <button type="button" className="btn btn--primary btn--sm" onClick={publishNow} disabled={Boolean(busy) || !accounts.length || needsMedia}>
                  <Icon name="send" size={14} /> {busy === 'publish' ? 'Publishing…' : draft.status === 'FAILED' ? 'Retry now' : 'Publish now'}
                </button>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setScheduleOpen(true)} disabled={Boolean(busy) || !accounts.length || needsMedia}>
                  <Icon name="calendar" size={14} /> Schedule
                </button>
              </>
            )}
            {draft.status === 'SCHEDULED' && draft.job_id && draft.job_status === 'SCHEDULED' && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={cancel} disabled={Boolean(busy)}>
                <Icon name="close" size={14} /> Cancel schedule
              </button>
            )}
            {canEdit && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditing(true)} disabled={Boolean(busy)}>
                <Icon name="edit" size={14} /> Edit
              </button>
            )}
            {(canReview || canPublish) && (
              <button type="button" className="btn btn--ghost btn--sm btn--danger" onClick={reject} disabled={Boolean(busy)}>
                Reject
              </button>
            )}
          </>
        )}
      </div>

      <Modal
        open={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        title="Schedule post"
        subtitle={`${platformLabel(draft.platform)} · the worker publishes it at this time`}
        footer={
          <>
            <button type="button" className="btn btn--ghost" onClick={() => setScheduleOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn btn--primary" onClick={schedule} disabled={busy === 'schedule'}>
              <Icon name="calendar" size={16} /> {busy === 'schedule' ? 'Scheduling…' : 'Schedule'}
            </button>
          </>
        }
      >
        <label className="field">
          <span className="field__label">Date and time (your local time)</span>
          <input className="input" type="datetime-local" value={when} min={toLocalInput(new Date())} onChange={(e) => setWhen(e.target.value)} />
        </label>
        <p className="app-muted">
          Scheduled posts are published by the worker process (<code>npm run worker</code>, included in <code>npm run dev</code>).
        </p>
      </Modal>
    </article>
  );
}

function ReviewView({ brand, reloadBrand }) {
  const toast = useToast();
  const [drafts, setDrafts] = useState(null);
  const [connections, setConnections] = useState([]);
  const [filter, setFilter] = useState('REVIEW');
  const [templates, setTemplates] = useState(POSTER_TEMPLATES);

  useEffect(() => {
    get('/api/posters?limit=1')
      .then((res) => {
        if (Array.isArray(res.templates) && res.templates.length) setTemplates(res.templates);
      })
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    try {
      const [d, c] = await Promise.all([get(`/api/brands/${brand.id}/generated-contents`), get(`/api/brands/${brand.id}/connections`)]);
      setDrafts(d.data);
      setConnections(c.data);
    } catch (err) {
      toast.error('Could not load review queue', err.message);
    }
  }, [brand.id, toast]);

  useEffect(() => {
    load();
  }, [load]);
  usePolling(load, 5000);

  const onChanged = useCallback(() => {
    load();
    reloadBrand();
  }, [load, reloadBrand]);

  const counts = useMemo(() => {
    const out = {};
    for (const f of FILTERS) out[f.key] = (drafts || []).filter((d) => !f.statuses || f.statuses.includes(d.status)).length;
    return out;
  }, [drafts]);

  const active = FILTERS.find((f) => f.key === filter);
  const visible = (drafts || []).filter((d) => !active.statuses || active.statuses.includes(d.status));

  return (
    <>
      <div className="filter-tabs" role="group" aria-label="Filter drafts">
        {FILTERS.map((f) => (
          <button key={f.key} type="button" className={`filter-tab${filter === f.key ? ' is-active' : ''}`} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
            {f.label}
            <span className="filter-tab__count">{counts[f.key]}</span>
          </button>
        ))}
      </div>

      {!drafts && (
        <div className="draft-grid">
          <Skeleton height={260} />
          <Skeleton height={260} />
        </div>
      )}
      {drafts && visible.length === 0 && (
        <div className="app-empty glass">
          <Icon name="checkCircle" size={28} />
          <p>{drafts.length ? 'Nothing here.' : 'No drafts yet. Generate some from the Sources tab.'}</p>
          {!drafts.length && (
            <Link className="btn btn--primary btn--sm" to={`/brands/${brand.id}/sources`}>
              Open sources
            </Link>
          )}
        </div>
      )}
      <div className="draft-grid">
        {visible.map((d) => (
          <DraftCard key={d.id} draft={d} connections={connections} templates={templates} onChanged={onChanged} />
        ))}
      </div>
    </>
  );
}

export default function ReviewPage() {
  return (
    <BrandShell title="Review queue" subtitle="Edit, approve or reject drafts, then publish now or schedule. Updates every 5 seconds.">
      {(brand, reloadBrand) => <ReviewView brand={brand} reloadBrand={reloadBrand} />}
    </BrandShell>
  );
}
