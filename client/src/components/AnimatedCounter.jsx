import useCountUp from '../hooks/useCountUp';
import useScrollReveal from '../hooks/useScrollReveal';

/**
 * A number that counts up from zero the first time it scrolls into view.
 * Screen readers get the final value straight away through the visually hidden text.
 */
export default function AnimatedCounter({ end, prefix = '', suffix = '', label, duration = 1600 }) {
  const [ref, isVisible] = useScrollReveal({ threshold: 0.4 });
  const value = useCountUp(end, { start: isVisible, duration });

  return (
    <div className="counter" ref={ref}>
      <span className="counter__value" aria-hidden="true">
        {prefix}
        {value}
        {suffix}
      </span>
      <span className="sr-only">
        {prefix}
        {end}
        {suffix}
      </span>
      {label && <span className="counter__label">{label}</span>}
    </div>
  );
}
