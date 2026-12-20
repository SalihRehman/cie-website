import { useEffect, useState } from 'react';
import { prefersReducedMotion } from './useScrollReveal';

/**
 * Animate a number from 0 to `end` with an ease-out curve.
 *
 * @param {number}  end
 * @param {object}  [options]
 * @param {boolean} [options.start=true]   Start when true (e.g. once visible).
 * @param {number}  [options.duration=1600] Duration in ms.
 * @param {number}  [options.decimals=0]
 * @returns {number}
 */
export default function useCountUp(end, { start = true, duration = 1600, decimals = 0 } = {}) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (!start) return undefined;
    if (prefersReducedMotion() || duration <= 0) {
      setValue(end);
      return undefined;
    }

    let frame = 0;
    const startTime = performance.now();

    const tick = (now) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3); // easeOutCubic
      setValue(end * eased);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [end, start, duration]);

  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}
