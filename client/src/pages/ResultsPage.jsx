import { useCallback, useEffect, useState } from 'react';
import { get } from '../api/client';
import useToast from '../hooks/useToast';
import usePolling from '../hooks/usePolling';
import BrandShell from '../components/BrandShell';
import { Icon, PlatformMark } from '../components/Icon';
import Skeleton from '../components/Skeleton';
import StatusBadge from '../components/StatusBadge';
import PublishStatus from '../components/PublishStatus';
import { platformLabel, timeAgo } from '../utils/format';

function ResultsView({ brand }) {
  const toast = useToast();
  const [jobs, setJobs] = useState(null);
  const [attempts, setAttempts] = useState(null);
  const [view, setView] = useState('jobs');

  const load = useCallback(async () => {
    try {
      const [j, r] = await Promise.all([get(`/api/publish-jobs?brandId=${brand.id}`), get(`/api/publish-results?brandId=${brand.id}`)]);
      setJobs(j.data);
      setAttempts(r.data);
    } catch (err) {
      toast.error('Could not load results', err.message);
    }
  }, [brand.id, toast]);

  useEffect(() => {
    load();
  }, [load]);
  usePolling(load, 5000);

  const published = (jobs || []).filter((j) => j.status === 'PUBLISHED');

  return (
    <>
      <dl className="demo-stats app-stats">
        <div className="demo-stat glass">
          <dt>Published</dt>
          <dd>{jobs ? published.length : '—'}</dd>
        </div>
        <div className="demo-stat glass">
          <dt>Scheduled</dt>
          <dd>{jobs ? jobs.filter((j) => j.status === 'SCHEDULED').length : '—'}</dd>
        </div>
        <div className="demo-stat glass">
          <dt>Failed</dt>
          <dd className={jobs && jobs.some((j) => j.status === 'FAILED') ? 'is-warning' : ''}>
            {jobs ? jobs.filter((j) => j.status === 'FAILED').length : '—'}
          </dd>
        </div>
        <div className="demo-stat glass">
          <dt>Attempts logged</dt>
          <dd>{attempts ? attempts.length : '—'}</dd>
        </div>
      </dl>

      <div className="filter-tabs" role="group" aria-label="View">
        <button type="button" className={`filter-tab${view === 'jobs' ? ' is-active' : ''}`} aria-pressed={view === 'jobs'} onClick={() => setView('jobs')}>
          Publish history
        </button>
        <button type="button" className={`filter-tab${view === 'attempts' ? ' is-active' : ''}`} aria-pressed={view === 'attempts'} onClick={() => setView('attempts')}>
          Every attempt (audit)
        </button>
      </div>

      {(!jobs || !attempts) && <Skeleton height={200} />}

      {jobs && view === 'jobs' && (
        <>
          {jobs.length === 0 && (
            <div className="app-empty glass">
              <Icon name="send" size={28} />
              <p>Nothing published yet. Approve a draft on the Review tab and press “Publish now”.</p>
            </div>
          )}
          <ul className="result-list">
            {jobs.map((job) => (
              <li key={job.id} className="result-card glass">
                <span className={`result-card__mark draft-card__platform--${job.platform}`}>
                  <PlatformMark platform={job.platform === 'facebook' || job.platform === 'instagram' ? 'meta' : job.platform} size={20} />
                </span>
                <div className="result-card__body">
                  <p className="result-card__title">{job.source_title}</p>
                  <p className="result-card__meta">
                    {platformLabel(job.platform)} · {job.account_name || 'account removed'} · updated {timeAgo(job.updated_at)}
                  </p>
                  <p className="result-card__text">{job.body.length > 240 ? `${job.body.slice(0, 240)}…` : job.body}</p>
                  <PublishStatus
                    status={job.status}
                    scheduledAt={job.scheduled_at}
                    nextAttemptAt={job.next_attempt_at}
                    attempts={job.attempts}
                    maxAttempts={job.max_attempts}
                    error={job.last_error}
                    postUrl={job.post_url}
                  />
                </div>
                {job.post_url && (
                  <a className="btn btn--ghost btn--sm result-card__open" href={job.post_url} target="_blank" rel="noopener noreferrer">
                    Open post <Icon name="external" size={14} />
                  </a>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {attempts && view === 'attempts' && (
        <div className="table-wrap glass">
          <table className="doc-table results-table">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Platform</th>
                <th scope="col">Result</th>
                <th scope="col">Post / error</th>
              </tr>
            </thead>
            <tbody>
              {attempts.length === 0 && (
                <tr>
                  <td colSpan={4}>No attempts yet.</td>
                </tr>
              )}
              {attempts.map((a) => (
                <tr key={a.id}>
                  <td>{new Date(a.created_at).toLocaleString()}</td>
                  <td>
                    {platformLabel(a.platform)}
                    <br />
                    <span className="app-muted">{a.account_name || ''}</span>
                  </td>
                  <td>
                    <StatusBadge status={a.status === 'SUCCESS' ? 'PUBLISHED' : 'FAILED'} size="sm" label={a.status === 'SUCCESS' ? 'Success' : 'Error'} />
                  </td>
                  <td className="results-table__detail">
                    {a.post_url ? (
                      <a href={a.post_url} target="_blank" rel="noopener noreferrer">
                        {a.post_url}
                      </a>
                    ) : (
                      a.error_message
                    )}
                    <details>
                      <summary>Raw platform response</summary>
                      <pre>{JSON.stringify(a.raw_response, null, 2)}</pre>
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export default function ResultsPage() {
  return (
    <BrandShell title="Results" subtitle="Publish history with links to the live posts, and every attempt with the raw platform response.">
      {(brand) => <ResultsView brand={brand} />}
    </BrandShell>
  );
}
