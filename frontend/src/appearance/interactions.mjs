// Pure math & accessibility helpers for AutoSim's tactile micro-interactions.
// Framework-neutral so both Next.js (web/) and Vite (frontend/) share identical behavior.

export function shouldReduceMotion() {
  if (typeof window === "undefined") return true;
  try {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
      return true;
    }
    if (document.documentElement?.dataset?.motion === "off") return true;
  } catch {
    return false;
  }
  return false;
}

export function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(min, Math.min(max, n));
}

export function computeMagneticOffset(
  clientX,
  clientY,
  rect,
  maxOffset = 6,
  reduced = false,
) {
  if (reduced || !rect || !rect.width || !rect.height) return { x: 0, y: 0 };
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const nx = clamp((clientX - cx) / (rect.width / 2), -1, 1);
  const ny = clamp((clientY - cy) / (rect.height / 2), -1, 1);
  return {
    x: Number((nx * maxOffset).toFixed(2)),
    y: Number((ny * maxOffset).toFixed(2)),
  };
}

export function clampTilt(velocityX, velocityY, maxDeg = 3, reduced = false) {
  if (reduced) return { rotateX: 0, rotateY: 0, skewX: 0 };
  const rotateY = clamp(velocityX * 0.14, -maxDeg, maxDeg);
  const rotateX = clamp(-velocityY * 0.12, -maxDeg, maxDeg);
  const skewX = clamp(velocityX * 0.05, -1.6, 1.6);
  return {
    rotateX: Number(rotateX.toFixed(2)),
    rotateY: Number(rotateY.toFixed(2)),
    skewX: Number(skewX.toFixed(2)),
  };
}

export function measurePillRect(containerRect, activeRect) {
  if (!containerRect || !activeRect || !activeRect.width) {
    return { left: 0, top: 0, width: 0, height: 0, visible: false };
  }
  return {
    left: Math.round(activeRect.left - containerRect.left),
    top: Math.round(activeRect.top - containerRect.top),
    width: Math.round(activeRect.width),
    height: Math.round(activeRect.height),
    visible: true,
  };
}

export function computeMenuOrigin(triggerRect, viewportWidth, viewportHeight) {
  if (!triggerRect) return "top right";
  const horizontal =
    triggerRect.left + triggerRect.width / 2 > (viewportWidth || 1200) / 2
      ? "right"
      : "left";
  const vertical =
    triggerRect.bottom + 240 > (viewportHeight || 800) ? "bottom" : "top";
  return `${vertical} ${horizontal}`;
}
