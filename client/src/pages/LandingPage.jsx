import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import Hero from '../components/Hero';
import PipelineDiagram from '../components/PipelineDiagram';
import FeatureCard from '../components/FeatureCard';
import ArchitectureCards from '../components/ArchitectureCards';
import RevealOnScroll from '../components/RevealOnScroll';
import { renderInline } from '../components/DocsSection';
import { Icon, PlatformMark } from '../components/Icon';
import { DATA_FLOW, FEATURES, PIPELINE_STEPS, PLATFORMS, TECH_STACK } from '../data/content';
import { prefersReducedMotion } from '../hooks/useScrollReveal';

function SectionHeader({ eyebrow, title, text, id }) {
  return (
    <RevealOnScroll className="section-header" variant="fade-up">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="section-title" id={id}>
        {title}
      </h2>
      {text && <p className="section-text">{text}</p>}
    </RevealOnScroll>
  );
}

export default function LandingPage() {
  const location = useLocation();

  // Scroll to /#section anchors (react-router does not do this by itself).
  useEffect(() => {
    if (!location.hash) return undefined;
    const id = decodeURIComponent(location.hash.slice(1));
    const t = window.setTimeout(() => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }, 40);
    return () => window.clearTimeout(t);
  }, [location.hash, location.key]);

  useEffect(() => {
    document.title = 'CIE — Content Intelligence Engine';
  }, []);

  return (
    <>
      <Hero />

      {/* How it works */}
      <section className="section" id="pipeline" aria-labelledby="pipeline-title">
        <div className="container">
          <SectionHeader
            id="pipeline-title"
            eyebrow="How it works"
            title={
              <>
                Eight stages from <span className="gradient-text">raw feed</span> to published post
              </>
            }
            text="Every item moves through the same pipeline. Each stage writes a typed record, so the path from source to social can always be traced."
          />
          <PipelineDiagram steps={PIPELINE_STEPS} />
        </div>
      </section>

      {/* Features */}
      <section className="section section--alt" id="features" aria-labelledby="features-title">
        <div className="container">
          <SectionHeader
            id="features-title"
            eyebrow="Features"
            title={
              <>
                Built for <span className="gradient-text">content teams</span> that ship daily
              </>
            }
            text="CIE handles intelligence, generation, quality and publishing in one pipeline, with a person in control wherever it matters."
          />
          <div className="bento">
            {FEATURES.map((feature, i) => (
              <FeatureCard key={feature.id} feature={feature} index={i} />
            ))}
          </div>
        </div>
      </section>

      {/* Architecture */}
      <section className="section" id="architecture" aria-labelledby="architecture-title">
        <div className="container">
          <SectionHeader
            id="architecture-title"
            eyebrow="Architecture"
            title={
              <>
                An async core with <span className="gradient-text">pluggable AI</span>
              </>
            }
            text="FastAPI and SQLAlchemy run async on PostgreSQL with pgvector. Celery workers on Redis handle the slow work, and an AI Factory abstracts the providers. Select a layer to explore it."
          />
          <RevealOnScroll variant="fade-up">
            <ArchitectureCards items={TECH_STACK} />
          </RevealOnScroll>

          <RevealOnScroll className="dataflow glass" variant="fade-up" delay={100}>
            <div className="dataflow__head">
              <Icon name="activity" size={18} />
              <h3>Data flow</h3>
            </div>
            <ol className="flow flow--compact">
              {DATA_FLOW.map((step, i) => (
                <li key={step} className="flow__step" style={{ '--i': i }}>
                  <span className="flow__chip">{step}</span>
                  {i < DATA_FLOW.length - 1 && (
                    <span className="flow__arrow" aria-hidden="true">
                      <Icon name="arrowRight" size={14} />
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </RevealOnScroll>
        </div>
      </section>

      {/* Platforms */}
      <section className="section section--alt" id="platforms" aria-labelledby="platforms-title">
        <div className="container">
          <SectionHeader
            id="platforms-title"
            eyebrow="Supported platforms"
            title={
              <>
                Publish where your <span className="gradient-text">audience lives</span>
              </>
            }
            text="Each platform has its own adapter. OAuth credentials are stored encrypted per brand in BrandPlatformConfig."
          />
          <div className="platform-grid">
            {PLATFORMS.map((platform, i) => (
              <RevealOnScroll
                as="article"
                key={platform.id}
                variant="fade-up"
                delay={i * 110}
                className={`platform-card glass platform-card--${platform.id}`}
                style={{ '--platform-color': platform.color }}
                aria-labelledby={`platform-${platform.id}`}
              >
                <div className="platform-card__head">
                  <span className="platform-card__logo">
                    <PlatformMark platform={platform.id} size={28} />
                  </span>
                  <div>
                    <h3 className="platform-card__name" id={`platform-${platform.id}`}>
                      {platform.name}
                    </h3>
                    <p className="platform-card__subtitle">{platform.subtitle}</p>
                  </div>
                </div>
                <dl className="platform-card__meta">
                  <div>
                    <dt>Adapter</dt>
                    <dd>
                      <code>{platform.adapter}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>Auth</dt>
                    <dd>{platform.auth}</dd>
                  </div>
                </dl>
                <ul className="check-list">
                  {platform.points.map((point) => (
                    <li key={point}>
                      <Icon name="check" size={16} />
                      <span>{renderInline(point)}</span>
                    </li>
                  ))}
                </ul>
                <p className={`platform-card__note platform-card__note--${platform.note.variant}`}>
                  <Icon name={platform.note.variant === 'warning' ? 'alert' : 'info'} size={16} />
                  {platform.note.text}
                </p>
              </RevealOnScroll>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
