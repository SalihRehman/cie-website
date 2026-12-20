import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom';
import { get } from '../api/client';
import { Icon } from './Icon';
import Skeleton from './Skeleton';

const TABS = [
  { to: 'sources', label: 'Sources', icon: 'rss' },
  { to: 'review', label: 'Review', icon: 'checkCircle' },
  { to: 'connections', label: 'Connections', icon: 'link' },
  { to: 'results', label: 'Results', icon: 'send' },
];

/**
 * Layout for /brands/:id/* pages: brand header, brand switcher and tabs.
 * `children` is a render function: (brand, reloadBrand) => ReactNode.
 */
export default function BrandShell({ title, subtitle, actions, children }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [brands, setBrands] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await get('/api/brands');
      setBrands(res.data);
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const brand = brands && brands.find((b) => String(b.id) === String(id));

  return (
    <div className="app-page container">
      <nav className="app-crumbs" aria-label="Breadcrumb">
        <Link to="/dashboard">Dashboard</Link>
        <Icon name="chevronRight" size={14} />
        {brands && brands.length > 1 ? (
          <select
            className="select select--inline"
            value={id}
            aria-label="Switch brand"
            onChange={(e) => {
              const tab = window.location.pathname.split('/').pop();
              navigate(`/brands/${e.target.value}/${tab}`);
            }}
          >
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        ) : (
          <span>{brand ? brand.name : '…'}</span>
        )}
      </nav>

      <header className="app-header">
        <div>
          <h1 className="app-title">{title}</h1>
          {subtitle && <p className="app-subtitle">{subtitle}</p>}
        </div>
        {actions && <div className="app-header__actions">{actions}</div>}
      </header>

      <nav className="app-tabs" aria-label="Brand sections">
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={`/brands/${id}/${tab.to}`}
            className={({ isActive }) => `app-tab${isActive ? ' is-active' : ''}`}
          >
            <Icon name={tab.icon} size={16} />
            {tab.label}
            {tab.to === 'review' && brand && brand.review_count > 0 && <span className="app-tab__count">{brand.review_count}</span>}
          </NavLink>
        ))}
      </nav>

      {error && (
        <div className="app-alert app-alert--error" role="alert">
          <Icon name="alert" size={18} /> {error}
        </div>
      )}
      {!brands && !error && (
        <div className="app-stack">
          <Skeleton height={90} />
          <Skeleton height={90} />
        </div>
      )}
      {brands && !brand && (
        <div className="app-empty glass">
          <Icon name="inbox" size={28} />
          <p>Brand not found.</p>
          <Link className="btn btn--primary btn--sm" to="/dashboard">
            Back to dashboard
          </Link>
        </div>
      )}
      {brand && children(brand, load)}
    </div>
  );
}
