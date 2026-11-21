import type { Bounds } from "../shared/island";

/** Cubic easing without overshoot: the anchored edge stays on screen. */
export function interpolateBounds(
  from: Bounds,
  to: Bounds,
  progress: number,
): Bounds {
  const t = 1 - Math.pow(1 - Math.max(0, Math.min(1, progress)), 3);
  const lerp = (a: number, b: number) => Math.round(a + (b - a) * t);
  return {
    x: lerp(from.x, to.x),
    y: lerp(from.y, to.y),
    width: lerp(from.width, to.width),
    height: lerp(from.height, to.height),
  };
}

export function animateBounds(
  from: Bounds,
  to: Bounds,
  apply: (bounds: Bounds) => void,
  duration = 280,
): () => void {
  const start = Date.now();
  const timer = setInterval(() => {
    const progress = Math.min(1, (Date.now() - start) / duration);
    apply(interpolateBounds(from, to, progress));
    if (progress === 1) clearInterval(timer);
  }, 16);
  return () => clearInterval(timer);
}
