import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Titled horizontal row using native scrolling (swipe, trackpad, keyboard) with
 * arrows on desktop. It never moves by itself. Styles: .rail-* in index.css.
 */
const Rail = ({ title, subtitle, eyebrow, linkTo, linkText = 'See all', tone = 'light', children }) => {
  const trackRef = useRef(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const start = el.scrollLeft <= 2;
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
    setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
  }, []);

  useEffect(() => {
    const observer = new ResizeObserver(measure);
    observer.observe(trackRef.current);
    return () => observer.disconnect();
  }, [measure, children]);

  const page = (dir) => {
    const el = trackRef.current;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: calm ? 'auto' : 'smooth' });
  };

  return (
    <section className={`rail rail--${tone}`} aria-label={title}>
      <div className="rail-head">
        <div>
          {eyebrow && <p className="rail-eyebrow">{eyebrow}</p>}
          <h2 className="rail-title">{title}</h2>
          {subtitle && <p className="rail-subtitle">{subtitle}</p>}
        </div>
        {linkTo && (
          <Link to={linkTo} className="rail-link" aria-label={`${linkText}: ${title}`}>
            {linkText} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
      </div>
      <div className="relative">
        <div ref={trackRef} className="rail-track" onScroll={measure}>{children}</div>
        {!edges.start && (
          <button type="button" className="rail-arrow left-0" onClick={() => page(-1)} aria-label={`Previous in ${title}`}>
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}
        {!edges.end && (
          <button type="button" className="rail-arrow right-0" onClick={() => page(1)} aria-label={`Next in ${title}`}>
            <ChevronRight className="h-6 w-6" />
          </button>
        )}
      </div>
    </section>
  );
};

export default Rail;
