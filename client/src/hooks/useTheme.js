import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'cie-theme';
const THEME_COLORS = { dark: '#0a0e1a', light: '#f5f7fc' };

/** Read the persisted theme. Dark is the default. */
function getInitialTheme() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch (err) {
    // localStorage can throw in private modes; fall through to the default.
  }
  return 'dark';
}

/**
 * Theme state synced to `<html data-theme>` and persisted in localStorage.
 * @returns {{ theme: 'dark'|'light', toggle: () => void, setTheme: Function }}
 */
export default function useTheme() {
  const [theme, setTheme] = useState(getInitialTheme);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    root.style.colorScheme = theme;

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_COLORS[theme]);

    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch (err) {
      // Persisting is best-effort.
    }
  }, [theme]);

  const toggle = useCallback(() => {
    setTheme((current) => (current === 'dark' ? 'light' : 'dark'));
  }, []);

  return { theme, toggle, setTheme };
}
