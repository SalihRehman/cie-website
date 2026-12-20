import { useEffect, useRef, useState } from 'react';

/** True when the user asked the OS to minimise motion. */
export function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Observe an element and report when it enters the viewport.
 *
 * @param {object}  [options]
 * @param {number}  [options.threshold=0.15]  Portion of the element that must be visible.
 * @param {string}  [options.rootMargin]      IntersectionObserver root margin.
 * @param {boolean} [options.once=true]       Stop observing after the first reveal.
 * @returns {[React.MutableRefObject, boolean]} A ref to attach, and the visibility flag.
 */
export default function useScrollReveal({
  threshold = 0.15,
  rootMargin = '0px 0px -8% 0px',
  once = true,
} = {}) {
  const ref = useRef(null);
  const [isVisible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;

    // No observer support or reduced motion: show immediately.
    if (typeof IntersectionObserver === 'undefined' || prefersReducedMotion()) {
      setVisible(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          if (once) observer.disconnect();
        } else if (!once) {
          setVisible(false);
        }
      },
      { threshold, rootMargin }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [threshold, rootMargin, once]);

  return [ref, isVisible];
}
