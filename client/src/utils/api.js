/**
 * Minimal fetch wrapper for the demo API.
 *
 * In development the CRA dev server proxies /api to http://localhost:4000
 * (see "proxy" in client/package.json), so the default base is relative.
 * Set REACT_APP_API_URL (e.g. http://localhost:4000) to call the API directly.
 */
export const API_BASE = (process.env.REACT_APP_API_URL || '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest(path, { method = 'GET', body, signal } = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      signal,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError('Cannot reach the API at http://localhost:4000. Is the server running?', 0);
  }

  let data = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch (err) {
      // The CRA proxy returns plain text/HTML when the backend is down.
      data = null;
    }
  }

  if (!response.ok) {
    const fallback =
      response.status >= 500 && !data
        ? 'The API is unreachable (proxy error). Start the server with `npm run dev`.'
        : `Request failed with status ${response.status}`;
    throw new ApiError((data && data.error) || fallback, response.status);
  }
  if (data === null) {
    throw new ApiError('The API returned an unexpected response. Is the server running on port 4000?', response.status);
  }
  return data;
}
