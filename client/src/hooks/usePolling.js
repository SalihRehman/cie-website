import { useEffect, useRef } from 'react';

/**
 * Call `fn` every `intervalMs` while the tab is visible. Pauses in background
 * tabs and runs once immediately when the tab becomes visible again.
 */
export default function usePolling(fn, intervalMs = 5000, enabled = true) {
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    if (!enabled) return undefined;
    const tick = () => {
      if (document.visibilityState === 'visible') fnRef.current();
    };
    const timer = window.setInterval(tick, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible') fnRef.current();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [intervalMs, enabled]);
}
