export const motionDuration = {
  instant: 80,
  fast: 140,
  normal: 200,
  slow: 280,
} as const;

export const motionEasing = {
  emphasized: 'cubic-bezier(0.2, 0, 0, 1)',
  enter: 'cubic-bezier(0, 0, 0, 1)',
  exit: 'cubic-bezier(0.4, 0, 1, 1)',
  standard: 'cubic-bezier(0.2, 0, 0, 1)',
} as const;

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function mapMotionDuration(duration = motionDuration.slow): number {
  return prefersReducedMotion() ? 0 : duration;
}
