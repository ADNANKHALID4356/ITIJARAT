import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import LazyImage from './LazyImage';

/**
 * Homepage hero: a row of 3:4 portrait cards that advances one card at a
 * time to the left, looping endlessly.
 *
 * Performance: the track is moved by writing its transform directly, so an
 * auto-advance never re-renders React. Card widths are pure CSS (index.css,
 * .hc-*), so there is no measuring and no layout shift.
 *
 * Accessibility (WCAG 2.2.2): auto-advance stops on hover, keyboard focus,
 * touch, a hidden tab and the pause button, and is off by default for users
 * who prefer reduced motion.
 */

const STEP_INTERVAL_MS = 1000;   // one card per second
const STEP_DURATION_MS = 550;    // slide animation, leaves the card at rest in between
const STEP_EASING = 'cubic-bezier(0.22, 0.61, 0.36, 1)';
const MAX_VISIBLE = 7;           // widest layout shows 5.3 cards: 7 covers every edge case
const EAGER_IMAGES = 6;          // cards that can be on screen at first paint
const SWIPE_THRESHOLD_PX = 40;
const IMAGE_SIZES = '(min-width: 1536px) 19vw, (min-width: 1024px) 23vw, (min-width: 768px) 30vw, (min-width: 640px) 42vw, 62vw';

/**
 * In-app path for a card link: site paths as they are, and full addresses on
 * this site (with or without www.) reduced to their path. Other sites: null.
 */
const sitePath = (url) => {
  if (url.startsWith('/') && !url.startsWith('//')) return url;
  try {
    const target = new URL(url);
    const bare = (host) => host.replace(/^www\./, '');
    if (bare(target.hostname) === bare(window.location.hostname)) return target.pathname + target.search + target.hash;
  } catch { /* not a valid address */ }
  return null;
};

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const HeroCard = memo(function HeroCard({ card, index, total, isClone }) {
  const isFirst = index === 0;
  const content = (
    <>
      <LazyImage
        src={card.image}
        optimizedImage={card.optimizedImage}
        alt=""
        sizes={IMAGE_SIZES}
        priority={isFirst}
        loading={index < EAGER_IMAGES ? 'eager' : 'lazy'}
        draggable={false}
        className="hc-card__img absolute inset-0 h-full w-full object-cover select-none"
      />
      <span className="hc-card__scrim" aria-hidden="true" />
      <h2 className="hc-card__heading">{card.heading}</h2>
    </>
  );

  const shared = {
    className: 'hc-card block',
    role: 'group',
    'aria-roledescription': 'slide',
    'aria-label': isClone ? undefined : `${(index % total) + 1} of ${total}: ${card.heading}`,
    'aria-hidden': isClone || undefined,
    tabIndex: isClone ? -1 : undefined
  };

  if (!card.link) return <div {...shared}>{content}</div>;
  // Every card opens in the same tab: in-app navigation for this site,
  // a normal same-tab link for another site.
  const path = sitePath(card.link);
  if (path) {
    return (
      <Link {...shared} to={path}>
        {content}
      </Link>
    );
  }
  return (
    <a {...shared} href={card.link} rel="noopener">
      {content}
    </a>
  );
});

/** Placeholder row with the exact geometry of the real carousel. */
export const HeroCardCarouselSkeleton = () => (
  <div className="hc-viewport" aria-busy="true" aria-label="Loading featured collections">
    <div className="hc-track">
      {Array.from({ length: MAX_VISIBLE }, (_, i) => (
        <div key={i} className="hc-card animate-pulse" />
      ))}
    </div>
  </div>
);

const HeroCardCarousel = ({ cards = [] }) => {
  const items = useMemo(
    () => (Array.isArray(cards) ? cards.filter((c) => c && c.image && c.heading) : []),
    [cards]
  );
  const total = items.length;
  const canLoop = total > 1;

  // Repeat short lists so one loop period is always wider than the screen,
  // then append the first MAX_VISIBLE cards so the seam is never visible.
  const { rendered, period } = useMemo(() => {
    if (!canLoop) return { rendered: items, period: 0 };
    let base = items;
    while (base.length < MAX_VISIBLE + 1) base = base.concat(items);
    return { rendered: base.concat(base.slice(0, MAX_VISIBLE)), period: base.length };
  }, [items, canLoop]);

  const trackRef = useRef(null);
  const indexRef = useRef(0);
  const movingRef = useRef(false);
  const settleTimerRef = useRef(null);
  const holdRef = useRef({ hover: false, focus: false, touch: false });
  const touchStartRef = useRef(null);
  const reducedMotionRef = useRef(prefersReducedMotion());

  const [userPaused, setUserPaused] = useState(() => prefersReducedMotion());

  const applyPosition = useCallback((index, animate) => {
    const track = trackRef.current;
    if (!track) return;
    indexRef.current = index;
    track.style.transition = animate && !reducedMotionRef.current
      ? `transform ${STEP_DURATION_MS}ms ${STEP_EASING}`
      : 'none';
    track.style.transform = `translate3d(calc(var(--step) * ${-index}), 0, 0)`;
  }, []);

  const settle = useCallback(() => {
    clearTimeout(settleTimerRef.current);
    if (!movingRef.current) return;
    movingRef.current = false;
    // Passed the last real card: jump back invisibly to its twin at the start.
    if (indexRef.current >= period) applyPosition(indexRef.current - period, false);
  }, [applyPosition, period]);

  const step = useCallback((delta) => {
    const track = trackRef.current;
    if (!canLoop || !track || movingRef.current) return;

    let from = indexRef.current;
    if (delta < 0 && from === 0) {
      // Going back from the first card: jump to its twin, then animate.
      applyPosition(period, false);
      void track.offsetWidth; // commit the jump before the transition starts
      from = period;
    }

    movingRef.current = true;
    applyPosition(from + delta, true);
    const duration = reducedMotionRef.current ? 0 : STEP_DURATION_MS;
    // transitionend can be skipped (hidden tab, interrupted transition): always settle.
    settleTimerRef.current = setTimeout(settle, duration + 60);
  }, [applyPosition, canLoop, period, settle]);

  // Reset to the first card whenever the card list changes.
  useEffect(() => {
    movingRef.current = false;
    clearTimeout(settleTimerRef.current);
    applyPosition(0, false);
  }, [applyPosition, period, items]);

  // Auto-advance. Ticks are skipped (not queued) while anything holds the carousel.
  useEffect(() => {
    if (!canLoop || userPaused) return undefined;
    const timer = setInterval(() => {
      const hold = holdRef.current;
      if (hold.hover || hold.focus || hold.touch || document.hidden) return;
      step(1);
    }, STEP_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [canLoop, userPaused, step]);

  // Follow OS reduced-motion changes.
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return undefined;
    const onChange = (e) => {
      reducedMotionRef.current = e.matches;
      if (e.matches) setUserPaused(true);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => () => clearTimeout(settleTimerRef.current), []);

  const onTransitionEnd = (e) => {
    if (e.target === e.currentTarget && e.propertyName === 'transform') settle();
  };

  const onTouchStart = (e) => {
    holdRef.current.touch = true;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e) => {
    holdRef.current.touch = false;
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  };

  if (total === 0) return null;

  const controlBase = 'absolute z-10 flex items-center justify-center text-[#2B1A1F] bg-white/95 shadow-[0_2px_10px_rgba(0,0,0,0.18)] transition hover:bg-white focus-visible:outline focus-visible:outline-3 focus-visible:outline-[#C49A6C]';

  return (
    <section
      className="hc-viewport bg-[#FAF7F3]"
      aria-roledescription="carousel"
      aria-label="Featured collections"
      // Real mouse only: a tap also fires "hover", which would never end.
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') holdRef.current.hover = true; }}
      onPointerLeave={() => { holdRef.current.hover = false; }}
      // Keyboard focus only: a clicked button keeps focus and would hold forever.
      onFocus={(e) => { holdRef.current.focus = e.target.matches(':focus-visible'); }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) holdRef.current.focus = false;
      }}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onTouchCancel={() => { holdRef.current.touch = false; touchStartRef.current = null; }}
      onKeyDown={onKeyDown}
    >
      <div
        ref={trackRef}
        className="hc-track"
        aria-live={userPaused ? 'polite' : 'off'}
        onTransitionEnd={onTransitionEnd}
      >
        {rendered.map((card, i) => (
          <HeroCard
            key={`${card._id || card.image}-${i}`}
            card={card}
            index={i}
            total={total}
            isClone={i >= total}
          />
        ))}
      </div>

      {canLoop && (
        <>
          <button
            type="button"
            onClick={() => step(-1)}
            aria-label="Previous card"
            className={`${controlBase} hidden md:flex left-1 top-1/2 h-24 w-11 -translate-y-1/2 rounded-r-lg`}
          >
            <ChevronLeft className="h-7 w-7" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => step(1)}
            aria-label="Next card"
            className={`${controlBase} hidden md:flex right-1 top-1/2 h-24 w-11 -translate-y-1/2 rounded-l-lg`}
          >
            <ChevronRight className="h-7 w-7" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => {
              // An explicit "play" wins over the button's own keyboard focus.
              if (userPaused) holdRef.current.focus = false;
              setUserPaused(!userPaused);
            }}
            aria-label={userPaused ? 'Play carousel' : 'Pause carousel'}
            aria-pressed={userPaused}
            className={`${controlBase} bottom-3 left-5 h-9 w-9 rounded-full sm:left-7 lg:left-9`}
          >
            {userPaused
              ? <Play className="h-4 w-4 translate-x-px" fill="currentColor" />
              : <Pause className="h-4 w-4" fill="currentColor" />}
          </button>
        </>
      )}
    </section>
  );
};

export default HeroCardCarousel;
