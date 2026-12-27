import React, { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useCategoryTree } from '../../hooks/useCategoryTree';

/**
 * Shop-by-category navigation: a dropdown on larger screens (from Browse All
 * and from the Categories button between the logo and search) and a slide-in
 * panel on phones.
 *
 * Categories: hooks/useCategoryTree.js (one cached request, shared).
 */

const SUBS_SHOWN = 8; // longer lists end in "View all" so columns stay even

/**
 * Splits the (sorted) categories into columns of similar height, keeping the
 * order down each column. A main category counts a little more than one of
 * its subcategory lines.
 */
const splitColumns = (tree, count) => {
  const weight = (main) => 1.25 + Math.min(main.subs.length, SUBS_SHOWN + 1);
  const total = tree.reduce((sum, main) => sum + weight(main), 0);
  const columns = [];
  let current = [];
  let filled = 0;
  tree.forEach((main, index) => {
    const left = tree.length - index; // categories not yet placed, this one included
    const columnsLeft = count - columns.length;
    const target = (total * (columns.length + 1)) / count;
    // Start the next column once this one is full, but never leave a column empty
    if (current.length && columnsLeft > 1 && (filled + weight(main) / 2 > target || left < columnsLeft)) {
      columns.push(current);
      current = [];
    }
    current.push(main);
    filled += weight(main);
  });
  if (current.length) columns.push(current);
  return columns;
};

const GridIcon = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true" {...props}>
    <path strokeLinecap="round" d="M4 6h16M4 12h16M4 18h16" />
  </svg>
);
const Chevron = ({ className = '' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true" className={className}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
  </svg>
);
const CloseIcon = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true" {...props}>
    <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
  </svg>
);

const Status = ({ isPending, isError }) => (
  <p className="px-1 py-6 text-sm text-[#746B6C] font-body">
    {isPending ? 'Loading categories…' : isError ? 'Categories could not be loaded. ' : 'No categories yet. '}
    {!isPending && <Link to="/categories" className="font-semibold text-[#5B1830] underline">See the categories page</Link>}
  </p>
);

const HOVER_CLOSE_MS = 150; // leaving the button briefly (e.g. towards the panel) keeps it open
const EDGE_GAP = 12;

/**
 * Desktop and tablet "Shop by category" dropdown, opened from either trigger:
 *  - variant "browse": the Browse All button in the second header row (opens on
 *    hover as before, and on click or keyboard)
 *  - variant "header": the Categories button between the logo and search (click)
 * The panel drops down under its button: heading, "View all products", then the
 * main categories in columns with their subcategories indented beneath.
 */
export const CategoryDropdown = ({ variant = 'browse' }) => {
  const { tree, isPending, isError } = useCategoryTree();
  const [open, setOpen] = useState(false);
  const [maxWidth, setMaxWidth] = useState(null);
  const [columnCount, setColumnCount] = useState(3);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const closeTimer = useRef(null);
  const panelId = useId();
  const { pathname, search } = useLocation();
  const hover = variant === 'browse';

  const show = () => {
    clearTimeout(closeTimer.current);
    // Never wider than the space right of the button
    const left = wrapRef.current?.getBoundingClientRect().left || 0;
    const room = Math.max(280, window.innerWidth - left - EDGE_GAP);
    setMaxWidth(room);
    setColumnCount(room >= 640 ? 3 : 2);
    setOpen(true);
  };
  const hideSoon = () => {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), HOVER_CLOSE_MS);
  };
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  // Close after navigating, on Escape (focus back on the button) and on outside clicks
  useEffect(() => { setOpen(false); }, [pathname, search]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') { setOpen(false); buttonRef.current?.focus(); }
    };
    const onDown = (e) => { if (!wrapRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  return (
    <div
      ref={wrapRef}
      className="relative flex-shrink-0"
      onMouseEnter={hover ? show : undefined}
      onMouseLeave={hover ? hideSoon : undefined}
    >
      {hover ? (
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => (open ? setOpen(false) : show())}
          className="bg-[#5B1830] hover:bg-[#350A1B] flex items-center space-x-1.5 px-3 py-1 rounded text-white text-xs font-semibold uppercase tracking-wider shadow-xs transition-colors cursor-pointer font-body"
        >
          <svg className="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" strokeWidth="2" /></svg>
          <span className="text-white">Browse All</span>
        </button>
      ) : (
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => (open ? setOpen(false) : show())}
          className={`ml-2 flex h-10 items-center gap-1.5 rounded-md border px-3 text-sm font-semibold transition-colors font-body lg:ml-3 ${open ? 'border-[#5B1830] bg-[#5B1830] text-white' : 'border-[#E8DED8] text-[#241A1D] hover:border-[#5B1830] hover:text-[#5B1830]'}`}
        >
          <GridIcon className="h-5 w-5" />
          <span>Categories</span>
          <Chevron className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      )}

      <div
        id={panelId}
        hidden={!open}
        style={maxWidth ? { maxWidth } : undefined}
        className={`cat-dropdown absolute left-0 top-full z-50 w-max min-w-[26rem] rounded-b-xl rounded-tr-xl border border-[#E8DED8] bg-[#FAF7F3] shadow-xl ${hover ? 'mt-1' : 'mt-2'}`}
      >
        <nav aria-label="Shop by category" className="max-h-[75vh] overflow-y-auto px-5 pb-4 pt-4">
          <div className="flex items-center justify-between gap-4 border-b border-[#E8DED8] pb-3">
            <h2 className="text-lg font-bold text-[#241A1D] font-body">Shop by category</h2>
            <Link to="/products" className="flex items-center gap-1 text-[0.95rem] font-semibold text-[#5B1830] hover:underline font-body">
              View all products <span aria-hidden="true">→</span>
            </Link>
          </div>
          {tree.length === 0 ? <Status isPending={isPending} isError={isError} /> : (
            // Each column is as wide as its longest name (within limits), so the
            // gaps between columns stay even instead of stretching the panel
            <div className="mt-3 flex items-start gap-x-10">
              {splitColumns(tree, columnCount).map((column) => (
              <ul key={column[0]._id} className="min-w-[8.5rem] max-w-[16rem]">
              {column.map((main) => (
                <li key={main._id} className="pb-1.5">
                  <Link to={main.url} className="block py-1.5 text-[0.95rem] font-semibold leading-snug text-[#241A1D] hover:text-[#5B1830] font-body">
                    {main.name}
                  </Link>
                  {main.subs.length > 0 && (
                    <ul className="pb-1 pl-3">
                      {main.subs.slice(0, SUBS_SHOWN).map((sub) => (
                        <li key={sub._id}>
                          <Link to={sub.url} className="block py-1 text-sm leading-snug text-[#746B6C] hover:text-[#5B1830] font-body">{sub.name}</Link>
                        </li>
                      ))}
                      {main.subs.length > SUBS_SHOWN && (
                        <li>
                          <Link to={main.url} className="block py-1 text-sm font-semibold text-[#5B1830] hover:underline font-body">
                            View all {main.subs.length}
                          </Link>
                        </li>
                      )}
                    </ul>
                  )}
                </li>
              ))}
              </ul>
              ))}
            </div>
          )}
        </nav>
      </div>
    </div>
  );
};

/** Phones: icon button plus a panel that slides in from the left. */
export const CategoryDrawer = () => {
  const { tree, isPending, isError } = useCategoryTree();
  const dialogRef = useRef(null);
  const [expanded, setExpanded] = useState(null);
  const titleId = useId();
  const { pathname, search } = useLocation();

  const close = () => dialogRef.current?.close();
  // Close after navigating (links also close it on click)
  useEffect(() => { dialogRef.current?.close(); }, [pathname, search]);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label="Shop by category"
        onClick={() => dialogRef.current?.showModal()}
        className="ml-1 flex h-11 w-10 flex-shrink-0 items-center justify-center rounded-md text-[#350A1B]"
      >
        <GridIcon className="h-[25px] w-[25px]" />
      </button>

      <dialog
        ref={dialogRef}
        className="menu-drawer"
        aria-labelledby={titleId}
        onClick={(e) => { if (e.target === dialogRef.current) close(); }}
      >
        <div className="flex h-full flex-col font-body">
          <div className="flex items-center justify-between border-b border-[#EDE5DF] px-4 py-2">
            <h2 id={titleId} className="font-display text-2xl font-bold text-[#241A1D]">Shop by category</h2>
            <button type="button" onClick={close} aria-label="Close" className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-[#6B6163] hover:bg-[#F5EFEB]">
              <CloseIcon className="h-5 w-5" />
            </button>
          </div>
          <nav aria-label="Shop by category" className="flex-1 overflow-y-auto px-2 pb-6">
            {tree.length === 0 ? <div className="px-2"><Status isPending={isPending} isError={isError} /></div> : (
              <ul className="divide-y divide-[#EDE5DF]">
                {tree.map((main) => {
                  const isOpen = expanded === main._id;
                  const subsId = `${titleId}-${main._id}`;
                  return (
                    <li key={main._id}>
                      <div className="flex items-center">
                        <Link to={main.url} onClick={close} className="flex min-h-12 flex-1 items-center px-2 font-semibold text-[#241A1D]">
                          {main.name}
                        </Link>
                        {main.subs.length > 0 && (
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            aria-controls={subsId}
                            aria-label={`${isOpen ? 'Hide' : 'Show'} ${main.name} subcategories`}
                            onClick={() => setExpanded(isOpen ? null : main._id)}
                            className="flex h-12 w-12 items-center justify-center text-[#8B6F63]"
                          >
                            <Chevron className={`h-5 w-5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                          </button>
                        )}
                      </div>
                      {main.subs.length > 0 && (
                        <ul id={subsId} hidden={!isOpen} className="pb-2 pl-4">
                          <li>
                            <Link to={main.url} onClick={close} className="flex min-h-11 items-center px-2 text-sm font-semibold text-[#5B1830]">
                              Shop all {main.name}
                            </Link>
                          </li>
                          {main.subs.map((sub) => (
                            <li key={sub._id}>
                              <Link to={sub.url} onClick={close} className="flex min-h-11 items-center px-2 text-sm text-[#5F5557]">{sub.name}</Link>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <Link to="/categories" onClick={close} className="mt-3 flex min-h-12 items-center justify-center rounded-lg border border-[#E8DED8] text-sm font-semibold text-[#5B1830]">
              See all categories
            </Link>
          </nav>
        </div>
      </dialog>
    </>
  );
};
