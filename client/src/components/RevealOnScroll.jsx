import useScrollReveal from '../hooks/useScrollReveal';

/**
 * Reveal children when they scroll into view.
 *
 * @param {object} props
 * @param {string} [props.as='div']           Element/tag to render.
 * @param {'fade-up'|'fade-in'|'slide-left'|'slide-right'|'zoom'} [props.variant='fade-up']
 * @param {number} [props.delay=0]            Stagger delay in ms.
 */
export default function RevealOnScroll({
  as: Tag = 'div',
  variant = 'fade-up',
  delay = 0,
  className = '',
  style,
  children,
  threshold,
  ...rest
}) {
  const [ref, isVisible] = useScrollReveal(threshold !== undefined ? { threshold } : undefined);

  return (
    <Tag
      ref={ref}
      className={`reveal reveal--${variant}${isVisible ? ' is-visible' : ''} ${className}`.trim()}
      style={{ ...style, '--reveal-delay': `${delay}ms` }}
      {...rest}
    >
      {children}
    </Tag>
  );
}
