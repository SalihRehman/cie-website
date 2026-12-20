import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import AnimatedCounter from './AnimatedCounter';
import StatusBadge from './StatusBadge';
import { Icon } from './Icon';
import { HERO_STATS } from '../data/content';
import { prefersReducedMotion } from '../hooks/useScrollReveal';

/** Rows of the animated mock pipeline window in the hero. */
const MOCK_ROWS = [
  { icon: 'radar', label: 'monitoring.py', detail: 'Polled RSS + HTML sources', status: 'LIVE', statusLabel: 'Running' },
  { icon: 'file', label: 'SourceItem', detail: 'Generative AI cuts first-draft time…', status: 'NEW' },
  { icon: 'tag', label: 'ClassificationResult', detail: 'AI & Machine Learning · relevance 0.88', status: 'CLASSIFIED' },
  { icon: 'sparkles', label: 'GeneratedContent', detail: 'LinkedIn variant · 612 chars', status: 'DRAFT' },
  { icon: 'shield', label: 'QualityCheck', detail: 'Rubric score 0.92 · pass', status: 'APPROVED', statusLabel: 'Passed' },
  { icon: 'send', label: 'PublishJob', detail: 'LinkedInAdapter · /rest/posts', status: 'SCHEDULED' },
];

/**
 * Hero: aurora gradient mesh, floating orbs, animated gradient headline,
 * count-up stats and a mock pipeline window with subtle mouse parallax.
 */
export default function Hero() {
  const heroRef = useRef(null);

  // Mouse parallax: write CSS variables straight to the DOM, once per frame.
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero || prefersReducedMotion() || !window.matchMedia('(pointer: fine)').matches) return undefined;

    let frame = 0;
    let nextX = 0;
    let nextY = 0;

    const apply = () => {
      frame = 0;
      hero.style.setProperty('--px', nextX.toFixed(3));
      hero.style.setProperty('--py', nextY.toFixed(3));
    };

    const onMove = (event) => {
      const rect = hero.getBoundingClientRect();
      nextX = (event.clientX - rect.left) / rect.width - 0.5;
      nextY = (event.clientY - rect.top) / rect.height - 0.5;
      if (!frame) frame = requestAnimationFrame(apply);
    };

    const onLeave = () => {
      nextX = 0;
      nextY = 0;
      if (!frame) frame = requestAnimationFrame(apply);
    };

    hero.addEventListener('pointermove', onMove);
    hero.addEventListener('pointerleave', onLeave);
    return () => {
      hero.removeEventListener('pointermove', onMove);
      hero.removeEventListener('pointerleave', onLeave);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <section className="hero" ref={heroRef} aria-labelledby="hero-title">
      <div className="hero__aurora" aria-hidden="true">
        <span className="aurora aurora--1" />
        <span className="aurora aurora--2" />
        <span className="aurora aurora--3" />
        <span className="aurora aurora--4" />
      </div>
      <div className="hero__grid" aria-hidden="true" />
      <span className="orb orb--1" aria-hidden="true" />
      <span className="orb orb--2" aria-hidden="true" />
      <span className="orb orb--3" aria-hidden="true" />

      <div className="container hero__inner">
        <div className="hero__copy">
          <p className="pill hero__pill anim-fade-up" style={{ '--anim-delay': '0ms' }}>
            <span className="pill__dot" aria-hidden="true" />
            Monitor · Classify · Generate · QC · Publish
          </p>

          <h1 id="hero-title" className="hero__title anim-fade-up" style={{ '--anim-delay': '80ms' }}>
            <span className="gradient-text gradient-text--animated">CIE</span>
            <span className="hero__title-dash"> — </span>
            <span className="hero__title-rest">Content Intelligence Engine</span>
          </h1>

          <p className="hero__tagline anim-fade-up" style={{ '--anim-delay': '160ms' }}>
            AI-powered content pipeline from source to social
          </p>

          <p className="hero__lead anim-fade-up" style={{ '--anim-delay': '240ms' }}>
            CIE monitors RSS and HTML sources, then classifies and scores what matters. It drafts on-brand posts
            with OpenAI, Anthropic or Gemini, checks every draft against a rubric, and publishes to Meta,
            LinkedIn and X with a person approving along the way.
          </p>

          <div className="hero__ctas anim-fade-up" style={{ '--anim-delay': '320ms' }}>
            <Link to="/demo" className="btn btn--primary btn--lg btn--magnetic">
              Get Started <Icon name="arrowRight" size={18} />
            </Link>
            <Link to="/docs" className="btn btn--ghost btn--lg">
              <Icon name="book" size={18} /> View Docs
            </Link>
          </div>

          <div className="hero__stats anim-fade-up" style={{ '--anim-delay': '400ms' }}>
            {HERO_STATS.map((stat) => (
              <AnimatedCounter key={stat.label} end={stat.end} suffix={stat.suffix} label={stat.label} />
            ))}
          </div>
        </div>

        <div className="hero__visual anim-fade-in" style={{ '--anim-delay': '300ms' }} aria-hidden="true">
          <div className="mock-window glass-strong">
            <div className="mock-window__bar">
              <span className="mock-window__dots">
                <span />
                <span />
                <span />
              </span>
              <span className="mock-window__title">cie · pipeline run</span>
              <span className="mock-window__live">
                <span className="pill__dot" /> live
              </span>
            </div>
            <ol className="mock-pipeline">
              {MOCK_ROWS.map((row, i) => (
                <li className="mock-pipeline__row" key={row.label} style={{ '--row': i }}>
                  <span className="mock-pipeline__icon">
                    <Icon name={row.icon} size={16} />
                  </span>
                  <span className="mock-pipeline__text">
                    <span className="mock-pipeline__label">{row.label}</span>
                    <span className="mock-pipeline__detail">{row.detail}</span>
                  </span>
                  <StatusBadge status={row.status} label={row.statusLabel} size="sm" />
                  <span className="mock-pipeline__progress" />
                </li>
              ))}
            </ol>
          </div>

          <div className="float-card float-card--qc glass-strong">
            <span className="float-card__icon float-card__icon--success">
              <Icon name="shield" size={18} />
            </span>
            <div>
              <p className="float-card__title">QC passed</p>
              <p className="float-card__meta">Rubric score 0.92</p>
            </div>
          </div>

          <div className="float-card float-card--publish glass-strong">
            <span className="float-card__icon">
              <Icon name="send" size={18} />
            </span>
            <div>
              <p className="float-card__title">Scheduled to LinkedIn</p>
              <p className="float-card__meta">PublishJob · Posts API</p>
            </div>
          </div>
        </div>
      </div>

      <a href="#pipeline" className="hero__scroll" aria-label="Scroll to How it works">
        <span className="hero__scroll-mouse" aria-hidden="true">
          <span />
        </span>
      </a>
    </section>
  );
}
