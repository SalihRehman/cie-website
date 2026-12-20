import { Navigate, useLocation } from 'react-router-dom';
import useAuth from '../hooks/useAuth';
import Skeleton from './Skeleton';

/** Renders children for signed-in users; otherwise redirects to /login?next=... */
export default function AuthGuard({ children }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="app-page container" aria-busy="true" aria-label="Checking session">
        <Skeleton width={180} height={14} radius={999} />
        <Skeleton width="50%" height={40} style={{ marginTop: 16 }} />
        <Skeleton width="100%" height={160} style={{ marginTop: 24 }} />
      </div>
    );
  }
  if (status !== 'authenticated') {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  return children;
}
