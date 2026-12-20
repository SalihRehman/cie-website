import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import ScrollProgress from './components/ScrollProgress';
import BackToTop from './components/BackToTop';
import CommandPalette from './components/CommandPalette';
import ToastViewport from './components/Toast';
import Skeleton from './components/Skeleton';
import AuthGuard from './components/AuthGuard';
import { prefersReducedMotion } from './hooks/useScrollReveal';

// Route-level code splitting.
const LandingPage = lazy(() => import('./pages/LandingPage'));
const DocsPage = lazy(() => import('./pages/DocsPage'));
const DemoPage = lazy(() => import('./pages/DemoPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const SourcesPage = lazy(() => import('./pages/SourcesPage'));
const ReviewPage = lazy(() => import('./pages/ReviewPage'));
const ConnectionsPage = lazy(() => import('./pages/ConnectionsPage'));
const ResultsPage = lazy(() => import('./pages/ResultsPage'));

function PageFallback() {
  return (
    <div className="page-fallback container" aria-busy="true" aria-label="Loading page">
      <Skeleton width={140} height={14} radius={999} />
      <Skeleton width="60%" height={44} />
      <Skeleton width="40%" height={44} />
      <Skeleton width="80%" height={16} style={{ marginTop: 16 }} />
      <Skeleton width="70%" height={16} />
    </div>
  );
}

function NotFound() {
  return (
    <section className="not-found container">
      <p className="eyebrow">404</p>
      <h1>
        This page was <span className="gradient-text">not published</span>.
      </h1>
      <p>The route you requested doesn’t exist.</p>
      <Link to="/" className="btn btn--primary">
        Back home
      </Link>
    </section>
  );
}

/** Soft glow that follows the cursor (desktop, fine pointer, motion allowed). */
function CursorGlow() {
  const ref = useRef(null);

  useEffect(() => {
    if (prefersReducedMotion() || !window.matchMedia('(pointer: fine)').matches) return undefined;
    const el = ref.current;
    let frame = 0;
    let x = -500;
    let y = -500;

    const apply = () => {
      frame = 0;
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    };
    const onMove = (e) => {
      x = e.clientX;
      y = e.clientY;
      el.classList.add('is-active');
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onLeave = () => el.classList.remove('is-active');

    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return <div className="cursor-glow" ref={ref} aria-hidden="true" />;
}

/**
 * Delegated micro-interactions for every `.btn`:
 *  - ripple on press
 *  - magnetic pull on `.btn--magnetic` (fine pointers only)
 */
function useButtonEffects() {
  useEffect(() => {
    const reduced = prefersReducedMotion();
    const finePointer = window.matchMedia('(pointer: fine)').matches;

    const onPointerDown = (e) => {
      const btn = e.target.closest && e.target.closest('.btn');
      if (!btn || reduced || btn.disabled) return;
      const rect = btn.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 2;
      const ripple = document.createElement('span');
      ripple.className = 'ripple';
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
      ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
      btn.appendChild(ripple);
      ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
    };

    const onPointerMove = (e) => {
      const btn = e.target.closest && e.target.closest('.btn--magnetic');
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const dx = (e.clientX - rect.left - rect.width / 2) / (rect.width / 2);
      const dy = (e.clientY - rect.top - rect.height / 2) / (rect.height / 2);
      btn.style.setProperty('--mag-x', `${(dx * 6).toFixed(1)}px`);
      btn.style.setProperty('--mag-y', `${(dy * 5).toFixed(1)}px`);
    };

    const onPointerOut = (e) => {
      const btn = e.target.closest && e.target.closest('.btn--magnetic');
      if (btn && !btn.contains(e.relatedTarget)) {
        btn.style.setProperty('--mag-x', '0px');
        btn.style.setProperty('--mag-y', '0px');
      }
    };

    document.addEventListener('pointerdown', onPointerDown);
    if (finePointer && !reduced) {
      document.addEventListener('pointermove', onPointerMove, { passive: true });
      document.addEventListener('pointerout', onPointerOut);
    }
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerout', onPointerOut);
    };
  }, []);
}

export default function App() {
  const location = useLocation();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  const closePalette = useCallback(() => setPaletteOpen(false), []);

  useButtonEffects();

  // Global shortcuts: Ctrl/Cmd+K toggles the palette; "/" opens it outside inputs.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      const tag = (e.target.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
      if (e.key === '/' && !typing) {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Scroll to top on page change (hash navigation is handled by each page).
  useEffect(() => {
    if (!location.hash) window.scrollTo(0, 0);
  }, [location.pathname, location.hash]);

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <ScrollProgress />
      <CursorGlow />
      <Navbar onOpenSearch={openPalette} />

      <main id="main" tabIndex={-1}>
        <div className="page-transition" key={location.pathname}>
          <Suspense fallback={<PageFallback />}>
            <Routes location={location}>
              <Route path="/" element={<LandingPage />} />
              <Route path="/docs" element={<DocsPage onOpenSearch={openPalette} />} />
              <Route path="/demo" element={<DemoPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/dashboard" element={<AuthGuard><DashboardPage /></AuthGuard>} />
              <Route path="/brands/:id" element={<Navigate to="review" replace />} />
              <Route path="/brands/:id/sources" element={<AuthGuard><SourcesPage /></AuthGuard>} />
              <Route path="/brands/:id/review" element={<AuthGuard><ReviewPage /></AuthGuard>} />
              <Route path="/brands/:id/connections" element={<AuthGuard><ConnectionsPage /></AuthGuard>} />
              <Route path="/brands/:id/results" element={<AuthGuard><ResultsPage /></AuthGuard>} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </div>
      </main>

      <Footer />
      <BackToTop />
      <CommandPalette open={paletteOpen} onClose={closePalette} />
      <ToastViewport />
    </>
  );
}
