import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from './Icon';

/**
 * Docs navigation: collapsible groups, with the current section highlighted
 * by scroll spy. On small screens it collapses behind a "Browse docs" toggle.
 */
export default function DocsSidebar({ groups, activeGroup, activeSection, onOpenSearch }) {
  const [collapsed, setCollapsed] = useState({});
  const [mobileOpen, setMobileOpen] = useState(false);

  const toggleGroup = (id) => setCollapsed((c) => ({ ...c, [id]: !c[id] }));

  return (
    <aside className={`docs-sidebar${mobileOpen ? ' is-open' : ''}`} aria-label="Documentation">
      <button
        type="button"
        className="docs-sidebar__mobile-toggle glass"
        onClick={() => setMobileOpen((o) => !o)}
        aria-expanded={mobileOpen}
        aria-controls="docs-sidebar-nav"
      >
        <Icon name="book" size={18} />
        <span>Browse docs</span>
        <Icon name="chevronDown" size={16} className="docs-sidebar__chevron" />
      </button>

      <div className="docs-sidebar__panel glass" id="docs-sidebar-nav">
        <button type="button" className="docs-sidebar__search" onClick={onOpenSearch}>
          <Icon name="search" size={16} />
          <span>Search docs…</span>
          <kbd className="kbd">Ctrl K</kbd>
        </button>

        <nav>
          {groups.map((group) => {
            const isCollapsed = !!collapsed[group.id];
            const listId = `sidebar-group-${group.id}`;
            return (
              <div className={`sidebar-group${group.id === activeGroup ? ' is-current' : ''}`} key={group.id}>
                <button
                  type="button"
                  className="sidebar-group__toggle"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={!isCollapsed}
                  aria-controls={listId}
                >
                  <Icon name={group.icon} size={16} />
                  <span>{group.label}</span>
                  <Icon name="chevronDown" size={14} className={`sidebar-group__chevron${isCollapsed ? ' is-collapsed' : ''}`} />
                </button>
                <ul id={listId} className={`sidebar-group__list${isCollapsed ? ' is-collapsed' : ''}`}>
                  {group.sections.map((section) => {
                    const isActive = group.id === activeGroup && section.id === activeSection;
                    return (
                      <li key={section.id}>
                        <Link
                          to={`/docs#${section.id}`}
                          className={`sidebar-link${isActive ? ' is-active' : ''}`}
                          aria-current={isActive ? 'location' : undefined}
                          onClick={() => setMobileOpen(false)}
                          tabIndex={isCollapsed ? -1 : 0}
                        >
                          {section.title}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>
      </div>
    </aside>
  );
}
