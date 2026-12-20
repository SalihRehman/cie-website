import { useEffect, useState } from 'react';
import { post } from '../api/client';
import { API_BASE } from '../utils/api';
import useToast from '../hooks/useToast';
import { Icon } from './Icon';

/** Fallback list; the Review page loads the real one from GET /api/posters. */
export const POSTER_TEMPLATES = [
  { id: 'bold', label: 'Bold Headline' },
  { id: 'gradient', label: 'Gradient Split' },
  { id: 'glass', label: 'Glass Card' },
  { id: 'stripe', label: 'Stripe' },
  { id: 'minimal', label: 'Minimal' },
];

const LOCKED = ['PUBLISHING', 'PUBLISHED'];
const HEADLINE_SOURCE = { ai: 'AI hook', fallback: 'first sentence', custom: 'custom' };

/** Image URL for a generated content's poster (same origin in dev via the proxy). */
export function posterSrc(content, { download = false } = {}) {
  if (!content) return null;
  const meta = content.poster_metadata || {};
  const base = meta.path ? `${API_BASE}${meta.path}` : content.poster_url;
  if (!base) return null;
  return download ? `${base}?download=1` : base;
}

function ratio(content) {
  const meta = (content && content.poster_metadata) || {};
  return meta.width && meta.height ? `${meta.width} / ${meta.height}` : '1200 / 630';
}

/** Small read-only thumbnail (demo cards, lists). */
export function PosterThumb({ content, className = '', onClick, title }) {
  const src = posterSrc(content);
  if (!src) return null;
  const img = <img src={src} alt={title || 'Generated poster'} loading="lazy" style={{ aspectRatio: ratio(content) }} />;
  return onClick ? (
    <button type="button" className={`poster-thumb ${className}`} onClick={onClick} title="Open details">
      {img}
    </button>
  ) : (
    <span className={`poster-thumb ${className}`}>{img}</span>
  );
}

/**
 * Poster preview with template picker, Regenerate and Download.
 *  - changing the template re-renders with the same headline
 *  - Regenerate writes a new headline (AI hook) and a new image
 */
export default function PosterPanel({ draft, templates = POSTER_TEMPLATES, onChanged, editable = true }) {
  const toast = useToast();
  const [template, setTemplate] = useState(draft.poster_template || templates[0].id);
  const [busy, setBusy] = useState(null);
  const [broken, setBroken] = useState(false);
  const src = posterSrc(draft);
  const meta = draft.poster_metadata || {};
  const locked = LOCKED.includes(draft.status);
  const canChange = editable && !locked;

  useEffect(() => {
    if (draft.poster_template) setTemplate(draft.poster_template);
    setBroken(false);
  }, [draft.poster_template, draft.poster_url]);

  const request = async (label, body, successText) => {
    setBusy(label);
    try {
      await post(`/api/generated-contents/${draft.id}/poster`, body);
      toast.success('Poster ready', successText);
      if (onChanged) onChanged();
    } catch (err) {
      toast.error('Could not create the poster', err.message);
    } finally {
      setBusy(null);
    }
  };

  const changeTemplate = (value) => {
    setTemplate(value);
    if (src) request('template', { template: value }, `${templates.find((t) => t.id === value)?.label || value} template applied.`);
  };

  return (
    <section className="poster" aria-label="Poster">
      <div className="poster__frame" style={{ aspectRatio: ratio(draft) }}>
        {src && !broken ? (
          <a href={src} target="_blank" rel="noopener noreferrer" title="Open full size">
            <img className="poster__img" src={src} alt={meta.headline ? `Poster: ${meta.headline}` : 'Generated poster'} loading="lazy" onError={() => setBroken(true)} />
          </a>
        ) : (
          <div className="poster__placeholder">
            <Icon name="image" size={26} />
            <span>{broken ? 'Poster file is missing.' : meta.error ? 'Poster could not be generated.' : 'No poster yet.'}</span>
          </div>
        )}
        {busy && (
          <div className="poster__busy" aria-live="polite">
            <Icon name="refresh" size={18} className="spin" /> Rendering…
          </div>
        )}
      </div>

      {src && meta.headline && (
        <p className="poster__headline">
          “{meta.headline}”
          <span>
            {HEADLINE_SOURCE[meta.headline_source] || meta.headline_source}
            {meta.width ? ` · ${meta.width}×${meta.height}` : ''}
          </span>
        </p>
      )}

      <div className="poster__controls">
        {canChange && (
          <label className="poster__template">
            <span className="sr-only">Poster template</span>
            <select className="select select--sm" value={template} onChange={(e) => changeTemplate(e.target.value)} disabled={Boolean(busy)}>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {canChange && (
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => request('regenerate', { template, regenerate: true }, 'New headline and image.')}
            disabled={Boolean(busy)}
          >
            <Icon name="refresh" size={14} className={busy === 'regenerate' ? 'spin' : ''} /> {src ? 'Regenerate Poster' : 'Create Poster'}
          </button>
        )}
        {src && !broken && (
          <a className="btn btn--ghost btn--sm" href={posterSrc(draft, { download: true })} download={`cie-poster-${draft.id}.png`}>
            <Icon name="download" size={14} /> Download Poster
          </a>
        )}
      </div>
    </section>
  );
}
