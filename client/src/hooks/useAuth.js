import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AUTH_EXPIRED_EVENT, get, getToken, post, setToken } from '../api/client';

const AuthContext = createContext(null);

/**
 * Session state: { user, status: 'loading' | 'authenticated' | 'anonymous' }.
 * The JWT lives in localStorage; /api/auth/me validates it on load.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState(getToken() ? 'loading' : 'anonymous');

  useEffect(() => {
    if (!getToken()) return undefined;
    let cancelled = false;
    get('/api/auth/me')
      .then((res) => {
        if (cancelled) return;
        setUser(res.user);
        setStatus('authenticated');
      })
      .catch(() => {
        if (cancelled) return;
        setToken(null);
        setUser(null);
        setStatus('anonymous');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onExpired = () => {
      setUser(null);
      setStatus('anonymous');
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, []);

  const finish = useCallback((res) => {
    setToken(res.token);
    setUser(res.user);
    setStatus('authenticated');
    return res.user;
  }, []);

  const login = useCallback((email, password) => post('/api/auth/login', { email, password }, { auth: false }).then(finish), [finish]);
  const register = useCallback(
    (email, password) => post('/api/auth/register', { email, password }, { auth: false }).then(finish),
    [finish]
  );
  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    setStatus('anonymous');
  }, []);

  const value = useMemo(() => ({ user, status, login, register, logout }), [user, status, login, register, logout]);
  return createElement(AuthContext.Provider, { value }, children);
}

export default function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>.');
  return ctx;
}
