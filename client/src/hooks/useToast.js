import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

/*
 * Two contexts keep re-renders cheap: components that only *fire* toasts use
 * the stable API context and never re-render when the toast list changes.
 * Only the viewport subscribes to the list.
 */
const ToastApiContext = createContext(null);
const ToastStateContext = createContext([]);

const MAX_TOASTS = 4;
const EXIT_MS = 220;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    // Mark as leaving first so the exit animation can play.
    setToasts((list) => list.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    window.setTimeout(() => {
      setToasts((list) => list.filter((t) => t.id !== id));
    }, EXIT_MS);
  }, []);

  const push = useCallback(
    ({ title, message = '', variant = 'info', duration = 4500 }) => {
      const id = nextId.current++;
      setToasts((list) => [...list.slice(-(MAX_TOASTS - 1)), { id, title, message, variant, duration }]);
      timers.current.set(id, window.setTimeout(() => dismiss(id), duration));
      return id;
    },
    [dismiss]
  );

  // Clear pending timers on unmount.
  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((timer) => clearTimeout(timer));
      pending.clear();
    };
  }, []);

  const api = useMemo(
    () => ({
      push,
      dismiss,
      success: (title, message) => push({ title, message, variant: 'success' }),
      error: (title, message) => push({ title, message, variant: 'error', duration: 6500 }),
      warning: (title, message) => push({ title, message, variant: 'warning', duration: 6000 }),
      info: (title, message) => push({ title, message, variant: 'info' }),
    }),
    [push, dismiss]
  );

  return createElement(
    ToastApiContext.Provider,
    { value: api },
    createElement(ToastStateContext.Provider, { value: toasts }, children)
  );
}

/** Fire toasts: `const toast = useToast(); toast.success('Saved')`. */
export default function useToast() {
  const ctx = useContext(ToastApiContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>.');
  return ctx;
}

/** Read the current toast list (used by the viewport). */
export function useToastState() {
  return useContext(ToastStateContext);
}
