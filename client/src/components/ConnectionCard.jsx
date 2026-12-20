import { Icon, PlatformMark } from './Icon';
import StatusBadge from './StatusBadge';

const PLATFORM_NAMES = { facebook: 'Facebook Page', instagram: 'Instagram Business', linkedin: 'LinkedIn', x: 'X' };

const NOTES = {
  meta: 'Connects every Facebook Page you grant, plus the Instagram business account linked to each Page. Meta tokens cannot be refreshed: reconnect when prompted.',
  linkedin: 'Posts to your personal LinkedIn profile (w_member_social). Tokens last about 60 days.',
  x: 'OAuth 2.0 with PKCE. Access tokens are refreshed automatically (offline.access).',
};

function expiryLabel(conn) {
  if (!conn.token_expiry) return conn.platform === 'facebook' || conn.platform === 'instagram' ? 'Page token, no expiry' : '';
  const date = new Date(conn.token_expiry);
  const days = Math.round((date.getTime() - Date.now()) / 86400000);
  if (conn.can_refresh) return 'Auto-refresh on';
  if (days < 0) return 'Expired';
  return `Expires in ${days} day${days === 1 ? '' : 's'}`;
}

/**
 * One integration (Meta, LinkedIn or X): configuration state, connect button
 * (redirects to the real platform consent screen) and connected accounts.
 */
export default function ConnectionCard({ integration, connections, onConnect, onDisconnect, connecting, disabled }) {
  const markPlatform = integration.key === 'meta' ? 'meta' : integration.key;
  const needsReconnect = connections.some((c) => c.status !== 'active');

  return (
    <article className={`connection-card glass platform-card--${integration.key}`}>
      <header className="connection-card__head">
        <span className={`connection-card__logo connection-card__logo--${integration.key}`}>
          <PlatformMark platform={markPlatform} size={26} />
        </span>
        <div>
          <h2 className="connection-card__title">{integration.label}</h2>
          <p className="connection-card__sub">
            {integration.configured ? (
              connections.length ? `${connections.length} account${connections.length === 1 ? '' : 's'} connected` : 'Not connected'
            ) : (
              'Not configured on the server'
            )}
          </p>
        </div>
      </header>

      <p className="connection-card__note">{NOTES[integration.key]}</p>

      {!integration.configured && (
        <div className="app-alert app-alert--warning">
          <Icon name="key" size={16} />
          <span>
            Set <code>{integration.missing.join(', ')}</code> in <code>.env</code> and restart the API. See the README for how to
            create the developer app.
          </span>
        </div>
      )}

      {connections.length > 0 && (
        <ul className="connection-list">
          {connections.map((conn) => (
            <li key={conn.id} className="connection-list__item">
              <div className="connection-list__main">
                <span className="connection-list__name">{conn.account_name || conn.account_id}</span>
                <span className="connection-list__meta">
                  {PLATFORM_NAMES[conn.platform]} · {expiryLabel(conn)}
                </span>
                {conn.status === 'needs_reconnect' && conn.metadata.reconnect_reason && (
                  <span className="connection-list__reason">{conn.metadata.reconnect_reason}</span>
                )}
              </div>
              <StatusBadge status={conn.status.toUpperCase()} size="sm" />
              <button
                type="button"
                className="icon-btn icon-btn--danger"
                onClick={() => onDisconnect(conn)}
                aria-label={`Disconnect ${conn.account_name}`}
                title="Disconnect"
              >
                <Icon name="trash" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        className={`btn ${needsReconnect || !connections.length ? 'btn--primary' : 'btn--ghost'} btn--block`}
        disabled={!integration.configured || connecting || disabled}
        onClick={() => onConnect(integration.key)}
      >
        <Icon name={connecting ? 'refresh' : 'link'} size={16} className={connecting ? 'spin' : ''} />
        {connecting
          ? 'Redirecting…'
          : needsReconnect
            ? `Reconnect ${integration.key === 'meta' ? 'Meta' : integration.label}`
            : connections.length
              ? 'Connect another account'
              : `Connect ${integration.key === 'meta' ? 'Meta' : integration.label}`}
      </button>
    </article>
  );
}
