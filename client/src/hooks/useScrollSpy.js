import { useEffect, useState } from 'react';

/**
 * Track which section is currently "active" while scrolling.
 *
 * A section becomes active once its top edge crosses `offset` pixels from the
 * top of the viewport. Scroll/resize work is batched into one
 * requestAnimationFrame per frame, so the handler never runs more than once
 * per paint.
 *
 * @param {string[]} ids                       Element ids, in document order.
 * @param {object}   [options]
 * @param {number}   [options.offset=120]      Activation line in px from the top.
 * @param {boolean}  [options.fallbackToFirst] Return the first id before any section is reached.
 * @returns {string} The active id, or '' when none.
 */
export default function useScrollSpy(ids, { offset = 120, fallbackToFirst = false } = {}) {
  const key = ids.join('|');
  const [active, setActive] = useState(fallbackToFirst && ids.length ? ids[0] : '');

  useEffect(() => {
    const list = key ? key.split('|') : [];
    if (!list.length) {
      setActive('');
      return undefined;
    }

    let frame = 0;

    const update = () => {
      frame = 0;
      const present = list.filter((id) => document.getElementById(id));
      let current = '';

      for (const id of present) {
        const el = document.getElementById(id);
        if (el.getBoundingClientRect().top - offset <= 0) current = id;
      }

      // At the very bottom, the last section wins even if it is short.
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (atBottom && present.length && window.scrollY > 0) current = present[present.length - 1];

      if (!current && fallbackToFirst && present.length) current = present[0];
      setActive(current);
    };

    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [key, offset, fallbackToFirst]);

  return active;
}
