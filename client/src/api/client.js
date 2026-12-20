/**
 * Authenticated API client for the app pages (dashboard, review, ...).
 *
 * - Sends the JWT from localStorage as "Authorization: Bearer ...".
 * - On 401 it clears the session and notifies the AuthProvider, which sends
 *   the user to /login.
 * - Errors carry the server's { error, details } so pages can show the real
 *   platform message (e.g. "Instagram requires media").
 *
 * The JWT is the only credential the browser ever holds. Platform OAuth
 * tokens stay encrypted on the server and are never sent here.
 */
import { API_BASE, ApiError } from '../utils/api';

const TOKEN_KEY = 'cie-token';
export const AUTH_EXPIRED_EVENT = 'cie:auth-expired';

export function getToken() {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch (err) {
    return null;
  }
}

export function setToken(token) {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch (err) {
    // Storage unavailable (private mode): session lasts for this tab only.
  }
}

export async function api(path, { method = 'GET', body, signal, auth = true } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = auth ? getToken() : null;
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      signal,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError('Cannot reach the API. Is the server running (npm run dev)?', 0);
  }

  if (response.status === 204) return null;

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch (err) {
      data = null;
    }
  }

  if (!response.ok) {
    if (response.status === 401 && token) {
      setToken(null);
      window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
    }
    const message =
      (data && data.error) ||
      (response.status >= 500 && !data ? 'The API is unreachable. Start it with `npm run dev`.' : `Request failed (${response.status})`);
    const error = new ApiError(message, response.status);
    error.details = data && data.details;
    error.data = data;
    throw error;
  }
  return data;
}

export const get = (path, opts) => api(path, opts);
export const post = (path, body, opts) => api(path, { ...opts, method: 'POST', body: body || {} });
export const patch = (path, body, opts) => api(path, { ...opts, method: 'PATCH', body });
export const del = (path, opts) => api(path, { ...opts, method: 'DELETE' });
