import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import ThemeToggle from './ThemeToggle';
import { Icon, Logo } from './Icon';
import useScrollSpy from '../hooks/useScrollSpy';
import { LANDING_NAV } from '../data/content';
import useAuth from '../hooks/useAuth';

const LANDING_IDS = LANDING_NAV.map((n) => n.id);
const NO_IDS = [];

/**
 * Sticky glass navbar: the blur strengthens once you scroll, landing anchors
 * get scroll-spy highlighting, and on mobile a hamburger opens a slide-in drawer.
 */
export default function Navbar({ onOpenSearch }) {
  const location = useLocation();
  const { status, logout } = useAuth();
  const signedIn = status === 'authenticated';
  const isLanding = location.pathname === '/';
  const isAppPage = /^\/(dashboard|brands|login|register)(\/|$)/.test(location.pathname);
  const [scrolled, setScrolled] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const activeSection = useScrollSpy(isLanding ? LANDING_IDS : NO_IDS, { offset: 160 });

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setScrolled(window.scrollY > 12);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  // Close the drawer on navigation.
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname, location.hash]);

  // Lock scroll + Escape to close while the drawer is open.
  useEffect(() => {
    if (!drawerOpen) return undefined;
    document.body.classList.add('no-scroll');
    const onKey = (e) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.classList.remove('no-scroll');
      document.removeEventListener('keydown', onKey);
    };
  }, [drawerOpen]);

  const sectionLinks = LANDING_NAV.map((item) => {
    const active = isLanding && activeSection === item.id;
    return (
      <Link
        key={item.id}
        to={`/#${item.id}`}
        className={`nav-link${active ? ' is-active' : ''}`}
        aria-current={active ? 'location' : undefined}
      >
        {item.label}
      </Link>
    );
  });

  const pageLinks = (
    <>
      <NavLink to="/docs" className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}>
        Docs
      </NavLink>
      <NavLink to="/demo" className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}>
        Demo
      </NavLink>
      {signedIn && (
        <NavLink
          to="/dashboard"
          className={({ isActive }) => `nav-link${isActive || location.pathname.startsWith('/brands/') ? ' is-active' : ''}`}
        >
          Dashboard
        </NavLink>
      )}
    </>
  );

  return (
    <header className={`navbar${scrolled ? ' is-scrolled' : ''}`}>
      <nav className="navbar__inner container" aria-label="Primary">
        <Link to="/" className="brand" aria-label="CIE home">
          <Logo size={30} idSuffix="nav" />
          <span className="brand__text">
            <span className="brand__name">CIE</span>
            <span className="brand__sub">Content Intelligence Engine</span>
          </span>
        </Link>

        <div className="navbar__links">
          {!isAppPage && (
            <>
              {sectionLinks}
              <span className="navbar__divider" aria-hidden="true" />
            </>
          )}
          {pageLinks}
        </div>

        <div className="navbar__actions">
          <button type="button" className="search-trigger" onClick={onOpenSearch} aria-label="Search documentation (Ctrl+K)">
            <Icon name="search" size={16} />
            <span className="search-trigger__label">Search</span>
            <kbd className="kbd">Ctrl K</kbd>
          </button>
          <ThemeToggle />
          {signedIn ? (
            <button type="button" className="btn btn--ghost btn--sm navbar__cta" onClick={logout}>
              <Icon name="logout" size={14} /> Sign out
            </button>
          ) : (
            <Link to="/login" className="btn btn--primary btn--sm navbar__cta">
              Sign in
            </Link>
          )}
          <button
            type="button"
            className={`hamburger${drawerOpen ? ' is-open' : ''}`}
            onClick={() => setDrawerOpen((o) => !o)}
            aria-label={drawerOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={drawerOpen}
            aria-controls="mobile-drawer"
          >
            <span />
            <span />
            <span />
          </button>
        </div>
      </nav>

      <div
        className={`drawer-overlay${drawerOpen ? ' is-open' : ''}`}
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
      />
      <aside
        id="mobile-drawer"
        className={`drawer glass-strong${drawerOpen ? ' is-open' : ''}`}
        aria-label="Mobile navigation"
        aria-hidden={!drawerOpen}
        inert={drawerOpen ? undefined : ''}
      >
        <p className="drawer__label">On this site</p>
        <div className="drawer__links">
          <NavLink to="/" end className={({ isActive }) => `drawer__link${isActive && !location.hash ? ' is-active' : ''}`}>
            <Icon name="home" size={18} /> Home
          </NavLink>
          {LANDING_NAV.map((item) => (
            <Link key={item.id} to={`/#${item.id}`} className="drawer__link drawer__link--sub">
              <Icon name="chevronRight" size={16} /> {item.label}
            </Link>
          ))}
          <NavLink to="/docs" className={({ isActive }) => `drawer__link${isActive ? ' is-active' : ''}`}>
            <Icon name="book" size={18} /> Documentation
          </NavLink>
          <NavLink to="/demo" className={({ isActive }) => `drawer__link${isActive ? ' is-active' : ''}`}>
            <Icon name="play" size={18} /> Pipeline demo
          </NavLink>
          {signedIn ? (
            <>
              <NavLink to="/dashboard" className={({ isActive }) => `drawer__link${isActive ? ' is-active' : ''}`}>
                <Icon name="layers" size={18} /> Dashboard
              </NavLink>
              <button type="button" className="drawer__link drawer__link--button" onClick={logout}>
                <Icon name="logout" size={18} /> Sign out
              </button>
            </>
          ) : (
            <NavLink to="/login" className={({ isActive }) => `drawer__link${isActive ? ' is-active' : ''}`}>
              <Icon name="lock" size={18} /> Sign in
            </NavLink>
          )}
        </div>
        <button
          type="button"
          className="btn btn--ghost btn--block"
          onClick={() => {
            setDrawerOpen(false);
            onOpenSearch();
          }}
        >
          <Icon name="search" size={16} /> Search docs
        </button>
      </aside>
    </header>
  );
}
