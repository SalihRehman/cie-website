import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { SEARCH_INDEX } from '../data/content';
import { Icon } from './Icon';

/** Score an entry against the query terms (no fuzzy library). */
function scoreEntry(entry, terms) {
  const title = entry.title.toLowerCase();
  const haystack = [entry.title, entry.group, entry.summary || '', ...(entry.keywords || [])]
    .join(' ')
    .toLowerCase();

  let total = 0;
  for (const term of terms) {
    if (!haystack.includes(term)) return 0;
    if (title.startsWith(term)) total += 6;
    else if (title.includes(term)) total += 4;
    else total += 1;
  }
  return total;
}

/**
 * Ctrl/Cmd+K command palette for jumping to pages and doc sections.
 * The `open` state is owned by App, which also binds the keyboard shortcut.
 */
export default function CommandPalette({ open, onClose }) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const navigate = useNavigate();

  const results = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return SEARCH_INDEX.slice(0, 10);
    return SEARCH_INDEX.map((entry) => ({ entry, score: scoreEntry(entry, terms) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 12)
      .map((r) => r.entry);
  }, [query]);

  // Reset and focus when opened; lock page scroll while open.
  useEffect(() => {
    if (!open) return undefined;
    setQuery('');
    setActiveIndex(0);
    const previouslyFocused = document.activeElement;
    document.body.classList.add('no-scroll');
    const t = window.setTimeout(() => inputRef.current && inputRef.current.focus(), 20);
    return () => {
      window.clearTimeout(t);
      document.body.classList.remove('no-scroll');
      if (previouslyFocused && previouslyFocused.focus) previouslyFocused.focus();
    };
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  // Keep the active option scrolled into view.
  useEffect(() => {
    const list = listRef.current;
    const el = list && list.querySelector(`[data-index="${activeIndex}"]`);
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  if (!open) return null;

  const select = (entry) => {
    onClose();
    navigate(entry.to);
  };

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((i) => (results.length ? (i + 1) % results.length : 0));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((i) => (results.length ? (i - 1 + results.length) % results.length : 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (results[activeIndex]) select(results[activeIndex]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'Tab') {
      // Keep focus inside the palette.
      event.preventDefault();
    }
  };

  const activeId = results[activeIndex] ? `cmdk-opt-${results[activeIndex].id}` : undefined;

  return createPortal(
    <div
      className="cmdk-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cmdk glass-strong" role="dialog" aria-modal="true" aria-label="Search documentation">
        <div className="cmdk__search">
          <Icon name="search" size={18} />
          <input
            ref={inputRef}
            className="cmdk__input"
            type="text"
            placeholder="Search docs, pages and sections…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            role="combobox"
            aria-expanded="true"
            aria-controls="cmdk-listbox"
            aria-activedescendant={activeId}
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck="false"
          />
          <kbd className="kbd">Esc</kbd>
        </div>

        <ul className="cmdk__list" id="cmdk-listbox" role="listbox" ref={listRef} aria-label="Results">
          {results.length === 0 && (
            <li className="cmdk__empty" role="presentation">
              No results for “{query}”.
            </li>
          )}
          {results.map((entry, index) => (
            <li
              key={entry.id}
              id={`cmdk-opt-${entry.id}`}
              data-index={index}
              role="option"
              aria-selected={index === activeIndex}
              className={`cmdk__item${index === activeIndex ? ' is-active' : ''}`}
              onMouseMove={() => setActiveIndex(index)}
              onClick={() => select(entry)}
            >
              <span className="cmdk__item-icon">
                <Icon name={entry.icon} size={17} />
              </span>
              <span className="cmdk__item-text">
                <span className="cmdk__item-title">{entry.title}</span>
                {entry.summary && <span className="cmdk__item-summary">{entry.summary}</span>}
              </span>
              <span className="cmdk__item-group">{entry.group}</span>
            </li>
          ))}
        </ul>

        <footer className="cmdk__footer">
          <span>
            <kbd className="kbd">↑</kbd>
            <kbd className="kbd">↓</kbd> navigate
          </span>
          <span>
            <kbd className="kbd">Enter</kbd> open
          </span>
          <span>
            <kbd className="kbd">Ctrl</kbd>
            <kbd className="kbd">K</kbd> toggle
          </span>
        </footer>
      </div>
    </div>,
    document.body
  );
}
