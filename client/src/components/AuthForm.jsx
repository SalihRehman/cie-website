import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import useAuth from '../hooks/useAuth';
import useToast from '../hooks/useToast';
import { Icon, Logo } from './Icon';

/** Shared sign-in / create-account form. */
export default function AuthForm({ mode }) {
  const isRegister = mode === 'register';
  const { login, register, status } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') && params.get('next').startsWith('/') ? params.get('next') : '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (status === 'authenticated') navigate(next, { replace: true });
  }, [status, next, navigate]);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (isRegister && password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const user = isRegister ? await register(email, password) : await login(email, password);
      toast.success(isRegister ? 'Account created' : 'Signed in', user.email);
      navigate(next, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="auth-page container">
      <div className="auth-card glass-strong">
        <div className="auth-card__brand">
          <Logo size={40} idSuffix="auth" />
          <p className="eyebrow">CIE workspace</p>
        </div>
        <h1 className="auth-card__title">{isRegister ? 'Create your account' : 'Welcome back'}</h1>
        <p className="auth-card__text">
          {isRegister
            ? 'Set up a brand, connect your social accounts and start publishing AI-assisted posts.'
            : 'Sign in to review drafts, manage connections and publish.'}
        </p>

        <form className="app-form" onSubmit={onSubmit} noValidate>
          <label className="field">
            <span className="field__label">Email</span>
            <input
              className="input"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="field">
            <span className="field__label">Password</span>
            <input
              className="input"
              type="password"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              required
              minLength={isRegister ? 8 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {isRegister && <span className="field__hint">At least 8 characters.</span>}
          </label>
          {isRegister && (
            <label className="field">
              <span className="field__label">Confirm password</span>
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </label>
          )}

          {error && (
            <p className="app-alert app-alert--error" role="alert">
              <Icon name="alert" size={16} /> {error}
            </p>
          )}

          <button type="submit" className="btn btn--primary btn--block btn--lg" disabled={busy || !email || !password}>
            {busy ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'}
          </button>
        </form>

        <p className="auth-card__switch">
          {isRegister ? (
            <>
              Already have an account? <Link to={`/login${params.get('next') ? `?next=${encodeURIComponent(next)}` : ''}`}>Sign in</Link>
            </>
          ) : (
            <>
              New to CIE? <Link to={`/register${params.get('next') ? `?next=${encodeURIComponent(next)}` : ''}`}>Create an account</Link>
            </>
          )}
        </p>
      </div>
    </section>
  );
}
