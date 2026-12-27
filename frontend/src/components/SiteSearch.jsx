import React, { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Building2, Clock, Layers, Recycle, Search, Store, X } from 'lucide-react';
import LazyImage from './LazyImage';
import SaleBadge from './SaleBadge';
import { formatPKR } from '../utils/pricing';
import {
  SEARCH_TYPES, clearRecentSearches, getRecentSearches, highlightParts,
  saveRecentSearch, searchUrl, typeLabel, useDebounced, useSiteSearch
} from '../utils/siteSearch';

const TYPE_ICONS = { category: Layers, wholesale: Store, used: Recycle, property: Building2 };

export const Highlight = ({ text, query }) => highlightParts(text, query).map((p, i) => (
  p.hit ? <mark key={i} className="ss-hit">{p.text}</mark> : <React.Fragment key={i}>{p.text}</React.Fragment>
));

const Thumb = ({ item }) => (item.image
  ? <LazyImage src={item.image} alt="" className="ss-thumb" width={48} height={48} priority enableModernFormats={false} />
  : <span className="ss-thumb ss-thumb--icon" aria-hidden="true">
      {React.createElement(TYPE_ICONS[item.type] || Search, { className: 'h-5 w-5' })}
    </span>);

/**
 * Header search with suggestions: the ten best matches across products,
 * categories, wholesale, used items and property while typing; recent
 * searches when the field is empty. ARIA combobox, usable by keyboard.
 */
// Phones: a short placeholder, so the box is not cut off beside the menu button
const NARROW = '(max-width: 639px)';
const subscribeNarrow = (cb) => {
  const mq = window.matchMedia(NARROW);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
const useNarrow = () => useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW).matches, () => false);

const SiteSearch = () => {
  const narrow = useNarrow();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const listId = useId();
  const boxRef = useRef(null);
  const inputRef = useRef(null);
  const [value, setValue] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState(getRecentSearches);
  const [panelTop, setPanelTop] = useState(56);

  // Keep the searched words in the field on the results page, and close on page change
  useEffect(() => {
    setValue(pathname === '/search' ? new URLSearchParams(search).get('q') || '' : '');
    setOpen(false);
  }, [pathname, search]);

  const typed = value.trim();
  const settled = useDebounced(typed, 180);
  const { data, isFetching, isError } = useSiteSearch(settled, { enabled: open });
  const showResults = typed.length >= 2;
  const results = showResults && data ? data.results : [];
  const stale = settled !== typed || isFetching;
  const counts = showResults && data ? data.counts : null;

  // Options the arrow keys move through: matches, else recent searches
  const options = showResults
    ? results.map((r) => ({ id: `${r.type}-${r.id}`, url: r.url, item: r }))
    : recent.map((term) => ({ id: `recent-${term}`, url: searchUrl(term), term }));
  const panelOpen = open && (showResults || recent.length > 0);

  useEffect(() => { setActive(-1); }, [settled, open]);

  // On phones the panel spans the screen just under the header
  useEffect(() => {
    if (!panelOpen) return;
    const header = boxRef.current?.closest('header');
    if (header) setPanelTop(Math.max(0, Math.round(header.getBoundingClientRect().bottom)));
  }, [panelOpen]);

  useEffect(() => {
    if (!panelOpen) return undefined;
    const outside = (e) => { if (!boxRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [panelOpen]);

  const go = (url, term = typed) => {
    saveRecentSearch(term);
    setRecent(getRecentSearches());
    setOpen(false);
    inputRef.current?.blur();
    navigate(url);
  };

  const submit = (e) => {
    e.preventDefault();
    if (active >= 0 && options[active]) return go(options[active].url, options[active].term || typed);
    if (typed) go(searchUrl(typed));
    return undefined;
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return setOpen(true);
      const n = options.length;
      if (!n) return undefined;
      setActive((i) => (e.key === 'ArrowDown' ? (i + 1) % n : (i <= 0 ? n - 1 : i - 1)));
    } else if (e.key === 'Escape') {
      if (open) { e.preventDefault(); setOpen(false); }
    }
    return undefined;
  };

  const activeId = active >= 0 && options[active] ? `${listId}-${active}` : undefined;
  const typesFound = counts ? SEARCH_TYPES.filter((t) => counts[t.key] > 0) : [];

  return (
    <div ref={boxRef} className="ss">
      <form onSubmit={submit} role="search" className="nav-search">
        <input
          ref={inputRef}
          type="search"
          enterKeyHint="search"
          role="combobox"
          aria-label="Search products, categories, wholesale, used items and property"
          aria-autocomplete="list"
          aria-expanded={panelOpen}
          aria-controls={listId}
          aria-activedescendant={activeId}
          autoComplete="off"
          spellCheck="false"
          maxLength={80}
          value={value}
          onChange={(e) => { setValue(e.target.value); setOpen(true); }}
          onFocus={() => { setRecent(getRecentSearches()); setOpen(true); }}
          onKeyDown={onKeyDown}
          placeholder={narrow ? 'Search' : 'Search products & more'}
          className="nav-search-input"
        />
        {value && (
          <button type="button" className="nav-search-clear" aria-label="Clear search"
            onClick={() => { setValue(''); inputRef.current?.focus(); }}>
            <X className="h-4 w-4" />
          </button>
        )}
        <button type="submit" className="nav-search-button" aria-label="Search">
          <Search className="h-[22px] w-[22px] md:h-5 md:w-5" strokeWidth={1.75} />
        </button>
      </form>

      {panelOpen && (
        <div className="ss-panel" style={{ '--ss-top': `${panelTop}px` }}>
          {showResults ? (
            <>
              <p className="ss-status" role="status" aria-live="polite">
                {isError ? 'Search is unavailable right now. Press Enter to try the results page.'
                  : !data ? 'Searching…'
                  : results.length ? `Top ${results.length} ${results.length === 1 ? 'match' : 'matches'}${stale ? ' · updating…' : ''}`
                  : stale ? 'Searching…' : `No matches for “${typed}”`}
              </p>
              <ul id={listId} role="listbox" aria-label="Suggestions" className={`ss-list${stale ? ' is-stale' : ''}`}>
                {results.map((r, i) => (
                  <li key={`${r.type}-${r.id}`} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
                    <Link to={r.url} tabIndex={-1} className={`ss-option${i === active ? ' is-active' : ''}`}
                      onMouseEnter={() => setActive(i)}
                      onClick={(e) => { e.preventDefault(); go(r.url); }}>
                      <Thumb item={r} />
                      <span className="ss-text">
                        <span className="ss-title"><Highlight text={r.title} query={settled} /></span>
                        {r.subtitle && <span className="ss-sub">{r.subtitle}</span>}
                      </span>
                      <span className="ss-end">
                        <span className={`ss-type ss-type--${r.type}`}>{typeLabel(r.type)}</span>
                        {r.price > 0 && (
                          <span className="ss-price">
                            {formatPKR(r.price)}
                            {r.originalPrice > r.price && <s className="ss-was">{formatPKR(r.originalPrice)}</s>}
                            <SaleBadge price={r.price} originalPrice={r.originalPrice} size="sm" className="ss-sale" />
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              {!stale && data && !results.length && (
                <p className="ss-empty">Check the spelling, or try a shorter word such as a category name.</p>
              )}
              {results.length > 0 && (
                <div className="ss-foot">
                  <Link to={searchUrl(typed)} className="ss-all" onClick={(e) => { e.preventDefault(); go(searchUrl(typed)); }}>
                    See all results for “{typed}”
                  </Link>
                  {typesFound.length > 1 && (
                    <span className="ss-chips">
                      {typesFound.map((t) => (
                        <Link key={t.key} to={searchUrl(typed, t.key)} className="ss-chip" tabIndex={-1}
                          onClick={(e) => { e.preventDefault(); go(searchUrl(typed, t.key)); }}>
                          {t.label} <span>{counts[t.key]}</span>
                        </Link>
                      ))}
                    </span>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="ss-status ss-status--row">
                <span>Recent searches</span>
                <button type="button" className="ss-clear-recent"
                  onClick={() => { clearRecentSearches(); setRecent([]); inputRef.current?.focus(); }}>
                  Clear
                </button>
              </div>
              <ul id={listId} role="listbox" aria-label="Recent searches" className="ss-list">
                {recent.map((term, i) => (
                  <li key={term} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
                    <Link to={searchUrl(term)} tabIndex={-1} className={`ss-option ss-option--recent${i === active ? ' is-active' : ''}`}
                      onMouseEnter={() => setActive(i)}
                      onClick={(e) => { e.preventDefault(); go(searchUrl(term), term); }}>
                      <Clock className="h-4 w-4 shrink-0 text-[#8A7F80]" aria-hidden="true" />
                      <span className="ss-title">{term}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default SiteSearch;
