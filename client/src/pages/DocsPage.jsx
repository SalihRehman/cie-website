import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import DocsSidebar from '../components/DocsSidebar';
import DocsSection from '../components/DocsSection';
import { Icon } from '../components/Icon';
import useScrollSpy from '../hooks/useScrollSpy';
import { prefersReducedMotion } from '../hooks/useScrollReveal';
import { DOC_GROUPS, DOC_SECTIONS } from '../data/content';

function groupForSection(id) {
  const section = DOC_SECTIONS.find((s) => s.id === id);
  return section ? section.groupId : null;
}

/**
 * Documentation: groups are tabs and sections show in the sidebar.
 * URL hashes (/docs#api-reference) select the right tab and scroll to the section.
 */
export default function DocsPage({ onOpenSearch }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [tab, setTab] = useState(
    () => groupForSection(decodeURIComponent(location.hash.slice(1))) || DOC_GROUPS[0].id
  );

  const groupIndex = Math.max(0, DOC_GROUPS.findIndex((g) => g.id === tab));
  const group = DOC_GROUPS[groupIndex];
  const sectionIds = useMemo(() => group.sections.map((s) => s.id), [group]);
  const activeSection = useScrollSpy(sectionIds, { offset: 150, fallbackToFirst: true });

  // React to hash changes: switch tab if needed, then scroll to the section.
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id) return undefined;
    const target = groupForSection(id);
    if (target) setTab(target);

    const t = window.setTimeout(() => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }, 60);
    return () => window.clearTimeout(t);
  }, [location.hash, location.key]);

  useEffect(() => {
    document.title = `${group.label} · Docs · CIE`;
  }, [group.label]);

  const selectTab = (id) => {
    const next = DOC_GROUPS.find((g) => g.id === id);
    if (next) navigate(`/docs#${next.sections[0].id}`);
  };

  const onTabKeyDown = (event) => {
    const keys = { ArrowRight: 1, ArrowLeft: -1 };
    if (!(event.key in keys)) return;
    event.preventDefault();
    const next = DOC_GROUPS[(groupIndex + keys[event.key] + DOC_GROUPS.length) % DOC_GROUPS.length];
    selectTab(next.id);
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`docs-tab-${next.id}`);
      if (el) el.focus();
    });
  };

  const prev = DOC_GROUPS[groupIndex - 1];
  const next = DOC_GROUPS[groupIndex + 1];

  return (
    <div className="docs-page">
      <div className="docs-hero">
        <div className="container">
          <p className="eyebrow">Documentation</p>
          <h1 className="docs-hero__title">
            CIE <span className="gradient-text">technical reference</span>
          </h1>
          <p className="docs-hero__text">
            Architecture, workflows, data models, APIs and configuration for the Content Intelligence Engine.
          </p>

          <div className="docs-tabs" role="tablist" aria-label="Documentation areas" onKeyDown={onTabKeyDown}>
            {DOC_GROUPS.map((g) => (
              <button
                key={g.id}
                id={`docs-tab-${g.id}`}
                type="button"
                role="tab"
                aria-selected={g.id === tab}
                aria-controls="docs-panel"
                tabIndex={g.id === tab ? 0 : -1}
                className={`docs-tab${g.id === tab ? ' is-active' : ''}`}
                onClick={() => selectTab(g.id)}
              >
                <Icon name={g.icon} size={16} />
                {g.label}
                <span className="docs-tab__count">{g.sections.length}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="container docs-layout">
        <DocsSidebar
          groups={DOC_GROUPS}
          activeGroup={tab}
          activeSection={activeSection}
          onOpenSearch={onOpenSearch}
        />

        <div className="docs-content" id="docs-panel" role="tabpanel" aria-labelledby={`docs-tab-${tab}`} key={tab}>
          {group.sections.map((section) => (
            <DocsSection key={section.id} section={section} />
          ))}

          <nav className="docs-pager" aria-label="Documentation areas">
            {prev ? (
              <Link to={`/docs#${prev.sections[0].id}`} className="docs-pager__link glass">
                <span className="docs-pager__dir">← Previous</span>
                <span className="docs-pager__label">{prev.label}</span>
              </Link>
            ) : (
              <span />
            )}
            {next ? (
              <Link to={`/docs#${next.sections[0].id}`} className="docs-pager__link docs-pager__link--next glass">
                <span className="docs-pager__dir">Next →</span>
                <span className="docs-pager__label">{next.label}</span>
              </Link>
            ) : (
              <Link to="/demo" className="docs-pager__link docs-pager__link--next glass">
                <span className="docs-pager__dir">Try it →</span>
                <span className="docs-pager__label">Pipeline Simulator</span>
              </Link>
            )}
          </nav>
        </div>
      </div>
    </div>
  );
}
