import { Link } from 'react-router-dom';
import { Icon, Logo } from './Icon';
import RevealOnScroll from './RevealOnScroll';

/** CTA band + link columns + bottom bar. Shown on every page. */
export default function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="footer">
      <div className="container">
        <RevealOnScroll className="cta-band glass" variant="zoom">
          <div className="cta-band__glow" aria-hidden="true" />
          <div className="cta-band__content">
            <p className="eyebrow">From source to social</p>
            <h2 className="cta-band__title">
              See the pipeline <span className="gradient-text">move content</span> in real time.
            </h2>
            <p className="cta-band__text">
              Classify, generate and approve drafts in the PostgreSQL-backed simulator, or read the full
              architecture reference.
            </p>
          </div>
          <div className="cta-band__actions">
            <Link to="/demo" className="btn btn--primary btn--lg btn--magnetic">
              Get Started <Icon name="arrowRight" size={18} />
            </Link>
            <Link to="/docs" className="btn btn--ghost btn--lg">
              View Docs
            </Link>
          </div>
        </RevealOnScroll>

        <div className="footer__grid">
          <div className="footer__brand">
            <Link to="/" className="brand" aria-label="CIE home">
              <Logo size={28} idSuffix="footer" />
              <span className="brand__text">
                <span className="brand__name">CIE</span>
                <span className="brand__sub">Content Intelligence Engine</span>
              </span>
            </Link>
            <p className="footer__tagline">AI-powered content pipeline from source to social.</p>
          </div>

          <nav className="footer__col" aria-label="Product">
            <h3 className="footer__heading">Product</h3>
            <Link to="/#pipeline">How it works</Link>
            <Link to="/#features">Features</Link>
            <Link to="/#architecture">Architecture</Link>
            <Link to="/#platforms">Platforms</Link>
          </nav>

          <nav className="footer__col" aria-label="Documentation">
            <h3 className="footer__heading">Docs</h3>
            <Link to="/docs#architecture">Architecture</Link>
            <Link to="/docs#api-reference">API Reference</Link>
            <Link to="/docs#status-flow">Status Flow</Link>
            <Link to="/docs#configuration">Configuration</Link>
          </nav>

          <nav className="footer__col" aria-label="Demo">
            <h3 className="footer__heading">Demo</h3>
            <Link to="/demo">Pipeline Simulator</Link>
            <Link to="/docs#business-rules">Business Rules</Link>
            <Link to="/docs#limitations">Limitations</Link>
            <Link to="/docs#knowledge-map">Knowledge Map</Link>
          </nav>
        </div>

        <div className="footer__bottom">
          <p>© {year} CIE — Content Intelligence Engine. Released under the MIT License.</p>
          <p className="footer__stack">
            Built with React 18 · Express · PostgreSQL · plain CSS
          </p>
        </div>
      </div>
    </footer>
  );
}
