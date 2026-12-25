'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clampTilt,
  computeMagneticOffset,
  computeMenuOrigin,
  measurePillRect,
  shouldReduceMotion,
} from './interactions.mjs';

/**
 * 1. Magnetic Button — subtle cursor-attracted pull (±6px) on primary CTAs.
 * Supports rendering as a <button> or <a> (when href is provided).
 */
export function MagneticButton({
  as = 'button',
  className = '',
  maxOffset = 6,
  children = null,
  onMouseMove = undefined,
  onMouseLeave = undefined,
  ...props
}) {
  const ref = useRef(null);
  const handleMove = (e) => {
    onMouseMove?.(e);
    if (!ref.current || shouldReduceMotion()) return;
    const { x, y } = computeMagneticOffset(
      e.clientX,
      e.clientY,
      ref.current.getBoundingClientRect(),
      maxOffset,
      false,
    );
    ref.current.style.setProperty('--mag-x', `${x}px`);
    ref.current.style.setProperty('--mag-y', `${y}px`);
  };
  const handleLeave = (e) => {
    onMouseLeave?.(e);
    if (!ref.current) return;
    ref.current.style.setProperty('--mag-x', '0px');
    ref.current.style.setProperty('--mag-y', '0px');
  };
  const Tag = props.href ? 'a' : as;
  return (
    <Tag
      ref={ref}
      className={`ux-magnetic ${className}`.trim()}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      {...props}
    >
      {children}
    </Tag>
  );
}

/**
 * 2. Hold to Confirm — press-and-hold confirmation button (default 650ms)
 * for destructive or sensitive actions, with full keyboard (Space/Enter) support.
 */
export function HoldToConfirmButton({
  onConfirm = undefined,
  duration = 650,
  label = 'Hold to confirm',
  holdingLabel = 'Keep holding…',
  confirmedLabel = 'Confirmed',
  className = '',
  disabled = false,
  ...props
}) {
  const [progress, setProgress] = useState(0);
  const [state, setState] = useState('idle'); // idle | holding | done
  const raf = useRef(null);
  const startRef = useRef(0);
  const firedRef = useRef(false);

  const cancel = useCallback(() => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
    if (!firedRef.current) {
      setProgress(0);
      setState('idle');
    }
  }, []);

  const begin = useCallback(() => {
    if (disabled || state === 'done') return;
    firedRef.current = false;
    setState('holding');
    if (shouldReduceMotion()) {
      firedRef.current = true;
      setProgress(1);
      setState('done');
      onConfirm?.();
      setTimeout(() => {
        firedRef.current = false;
        setProgress(0);
        setState('idle');
      }, 900);
      return;
    }
    startRef.current = performance.now();
    const tick = (now) => {
      const pct = Math.min(1, (now - startRef.current) / duration);
      setProgress(pct);
      if (pct >= 1) {
        firedRef.current = true;
        setState('done');
        onConfirm?.();
        setTimeout(() => {
          firedRef.current = false;
          setProgress(0);
          setState('idle');
        }, 1000);
        return;
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, [disabled, duration, onConfirm, state]);

  useEffect(() => () => cancel(), [cancel]);

  return (
    <button
      type="button"
      disabled={disabled}
      className={`ux-hold-btn ${className}`.trim()}
      data-hold-state={state}
      style={{ '--hold-progress': progress }}
      onPointerDown={begin}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          begin();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') cancel();
      }}
      {...props}
    >
      <span className="ux-hold-fill" aria-hidden="true" />
      <span className="ux-hold-label">
        {state === 'done'
          ? confirmedLabel
          : state === 'holding'
            ? holdingLabel
            : label}
      </span>
    </button>
  );
}

/**
 * 3. Tap Pill Glide — hook returning container ref + gliding indicator style
 * for any tab strip with `[aria-pressed="true"]` or `.active`.
 */
export function usePillGlide(activeKey) {
  const containerRef = useRef(null);
  const [pill, setPill] = useState({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
    visible: false,
  });

  const measure = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const active = el.querySelector(
      '[aria-pressed="true"], [aria-selected="true"], [aria-current="page"], .active',
    );
    if (!active) {
      setPill((p) => (p.visible ? { ...p, visible: false } : p));
      return;
    }
    setPill(
      measurePillRect(
        el.getBoundingClientRect(),
        active.getBoundingClientRect(),
      ),
    );
  }, []);

  useEffect(() => {
    measure();
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [activeKey, measure]);

  return { containerRef, pill };
}

/**
 * 4. Search Expand — compact circular glass icon pill that smoothly expands
 * horizontally into a filter input on click/focus and collapses on Escape.
 */
export function SearchExpand({
  value = '',
  onChange = undefined,
  placeholder = 'Filter…',
  ariaLabel = 'Filter items',
  className = '',
}) {
  const [open, setOpen] = useState(Boolean(value));
  const inputRef = useRef(null);

  const expand = () => {
    setOpen(true);
    setTimeout(() => inputRef.current?.focus(), 30);
  };

  return (
    <div
      className={`ux-search-expand ${open || value ? 'is-open' : ''} ${className}`.trim()}
    >
      <button
        type="button"
        className="ux-search-trigger"
        aria-label={ariaLabel}
        aria-expanded={open || Boolean(value)}
        onClick={expand}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      </button>
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          if (!value) setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            onChange('');
            setOpen(false);
            e.currentTarget.blur();
          }
        }}
      />
      {value && (
        <button
          type="button"
          className="ux-search-clear"
          aria-label="Clear filter"
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
        >
          ×
        </button>
      )}
    </div>
  );
}

/**
 * 5. Skeleton Handoff — frosted glass shimmer skeleton that cross-fades cleanly
 * into real content once loaded.
 */
export function SkeletonHandoff({
  loading = false,
  rows = 3,
  className = '',
  children = null,
}) {
  if (loading) {
    return (
      <div
        className={`ux-skeleton-group ${className}`.trim()}
        role="status"
        aria-label="Loading content"
      >
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="ux-skeleton"
            style={{ width: i === rows - 1 ? '68%' : '100%' }}
          />
        ))}
      </div>
    );
  }
  return <div className={`ux-handoff-enter ${className}`.trim()}>{children}</div>;
}

/**
 * 6. Origin-Aware Menu — frosted glass popover that scales & fades from
 * the exact edge of its trigger button.
 */
export function OriginMenu({
  label = 'Menu',
  triggerClassName = '',
  menuClassName = '',
  children = null,
}) {
  const [open, setOpen] = useState(false);
  const [origin, setOrigin] = useState('top right');
  const wrapRef = useRef(null);
  const triggerRef = useRef(null);

  const toggle = () => {
    if (!open && triggerRef.current) {
      setOrigin(
        computeMenuOrigin(
          triggerRef.current.getBoundingClientRect(),
          window.innerWidth,
          window.innerHeight,
        ),
      );
    }
    setOpen((v) => !v);
  };

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="ux-origin-wrap" ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`ux-toggle-squash ${triggerClassName}`.trim()}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={toggle}
      >
        {label}
      </button>
      {open && (
        <div
          className={`ux-origin-menu ${menuClassName}`.trim()}
          role="menu"
          style={{ transformOrigin: origin }}
          onClick={() => setOpen(false)}
        >
          {children}
        </div>
      )}
    </div>
  );
}

/**
 * 7. Velocity Tilt — pointer-velocity kinetic micro-tilt (±3deg max)
 * for hero headlines, KPI cards, and spotlight surfaces.
 */
export function useVelocityTilt(maxDeg = 2.6) {
  const ref = useRef(null);
  const last = useRef({ x: 0, y: 0, t: 0 });
  const timer = useRef(null);

  const onPointerMove = useCallback(
    (e) => {
      if (!ref.current || shouldReduceMotion()) return;
      const now = performance.now();
      const dt = Math.max(8, now - (last.current.t || now));
      const vx = last.current.t ? ((e.clientX - last.current.x) / dt) * 16 : 0;
      const vy = last.current.t ? ((e.clientY - last.current.y) / dt) * 16 : 0;
      last.current = { x: e.clientX, y: e.clientY, t: now };
      const { rotateX, rotateY, skewX } = clampTilt(vx, vy, maxDeg, false);
      ref.current.style.setProperty('--vt-rx', `${rotateX}deg`);
      ref.current.style.setProperty('--vt-ry', `${rotateY}deg`);
      ref.current.style.setProperty('--vt-sk', `${skewX}deg`);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        if (!ref.current) return;
        ref.current.style.setProperty('--vt-rx', '0deg');
        ref.current.style.setProperty('--vt-ry', '0deg');
        ref.current.style.setProperty('--vt-sk', '0deg');
      }, 140);
    },
    [maxDeg],
  );

  const onPointerLeave = useCallback(() => {
    last.current.t = 0;
    clearTimeout(timer.current);
    if (!ref.current) return;
    ref.current.style.setProperty('--vt-rx', '0deg');
    ref.current.style.setProperty('--vt-ry', '0deg');
    ref.current.style.setProperty('--vt-sk', '0deg');
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return { ref, onPointerMove, onPointerLeave };
}
