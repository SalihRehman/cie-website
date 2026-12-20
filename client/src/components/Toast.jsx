import useToast, { useToastState } from '../hooks/useToast';
import { Icon } from './Icon';

const ICONS = {
  success: 'checkCircle',
  error: 'xCircle',
  warning: 'alert',
  info: 'info',
};

/** Renders the toast stack. Mount once, inside <ToastProvider>. */
export default function ToastViewport() {
  const toasts = useToastState();
  const { dismiss } = useToast();

  return (
    <div className="toast-viewport" aria-live="polite" aria-relevant="additions">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`toast toast--${t.variant}${t.leaving ? ' is-leaving' : ''}`}
          role={t.variant === 'error' ? 'alert' : 'status'}
        >
          <span className="toast__icon">
            <Icon name={ICONS[t.variant] || 'info'} size={20} />
          </span>
          <div className="toast__body">
            <p className="toast__title">{t.title}</p>
            {t.message && <p className="toast__message">{t.message}</p>}
          </div>
          <button type="button" className="toast__close" onClick={() => dismiss(t.id)} aria-label="Dismiss notification">
            <Icon name="close" size={16} />
          </button>
          <span className="toast__progress" style={{ animationDuration: `${t.duration}ms` }} aria-hidden="true" />
        </div>
      ))}
    </div>
  );
}
