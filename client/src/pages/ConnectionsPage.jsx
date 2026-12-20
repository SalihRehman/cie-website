import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { del, get } from '../api/client';
import useToast from '../hooks/useToast';
import BrandShell from '../components/BrandShell';
import ConnectionCard from '../components/ConnectionCard';
import { Icon } from '../components/Icon';
import Skeleton from '../components/Skeleton';

const KEY_PLATFORMS = { meta: ['facebook', 'instagram'], linkedin: ['linkedin'], x: ['x'] };

function ConnectionsView({ brand, reloadBrand }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [status, setStatus] = useState(null);
  const [connections, setConnections] = useState(null);
  const [connecting, setConnecting] = useState(null);

  const load = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([get('/api/oauth/status'), get(`/api/brands/${brand.id}/connections`)]);
      setStatus(s);
      setConnections(c.data);
    } catch (err) {
      toast.error('Could not load connections', err.message);
    }
  }, [brand.id, toast]);

  useEffect(() => {
    load();
  }, [load]);

  // Result of the OAuth round trip (?oauth=x&connected=1 or ?error=...).
  useEffect(() => {
    const platform = params.get('oauth');
    if (!platform) return;
    if (params.get('error')) toast.error(`Could not connect ${platform}`, params.get('error'));
    else if (params.get('connected')) toast.success(`${platform === 'meta' ? 'Meta' : platform === 'x' ? 'X' : 'LinkedIn'} connected`, `${params.get('connected')} account(s) linked`);
    navigate(`/brands/${brand.id}/connections`, { replace: true });
    reloadBrand();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connect = async (key) => {
    setConnecting(key);
    try {
      const res = await get(`/api/oauth/${key}/connect?brandId=${brand.id}`);
      // Real platform consent screen; it redirects back to /api/oauth/:key/callback.
      window.location.assign(res.url);
    } catch (err) {
      toast.error('Could not start connection', err.message);
      setConnecting(null);
    }
  };

  const disconnect = async (conn) => {
    // eslint-disable-next-line no-alert
    if (!window.confirm(`Disconnect ${conn.account_name}? Scheduled posts for this account are cancelled.`)) return;
    try {
      await del(`/api/connections/${conn.id}`);
      toast.info('Disconnected', `${conn.account_name}. You can also revoke the app in the platform's settings.`);
      load();
      reloadBrand();
    } catch (err) {
      toast.error('Could not disconnect', err.message);
    }
  };

  if (!status || !connections) {
    return (
      <div className="connection-grid">
        <Skeleton height={260} />
        <Skeleton height={260} />
        <Skeleton height={260} />
      </div>
    );
  }

  return (
    <>
      {!status.encryption_configured && (
        <div className="app-alert app-alert--error" role="alert">
          <Icon name="lock" size={18} />
          <span>
            <code>ENCRYPTION_KEY</code> is not set on the server, so tokens cannot be stored. Add a 64-character hex key to <code>.env</code> and
            restart the API.
          </span>
        </div>
      )}
      <div className="connection-grid">
        {status.platforms.map((integration) => (
          <ConnectionCard
            key={integration.key}
            integration={integration}
            connections={connections.filter((c) => KEY_PLATFORMS[integration.key].includes(c.platform))}
            onConnect={connect}
            onDisconnect={disconnect}
            connecting={connecting === integration.key}
            disabled={!status.encryption_configured || Boolean(connecting)}
          />
        ))}
      </div>
      <p className="app-muted app-note">
        <Icon name="shield" size={14} /> Access and refresh tokens are encrypted with AES-256-GCM on the server and are never sent to the browser.
        OAuth uses a single-use <code>state</code> value (CSRF protection) and PKCE for X.
      </p>
    </>
  );
}

export default function ConnectionsPage() {
  return (
    <BrandShell title="Connections" subtitle="Connect the social accounts this brand publishes to. You sign in on the platform itself.">
      {(brand, reloadBrand) => <ConnectionsView brand={brand} reloadBrand={reloadBrand} />}
    </BrandShell>
  );
}
