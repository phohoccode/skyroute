import type { UserRole } from './types';

const sensitiveQueryKey = /(^|_)(access|auth|refresh|session)?token($|_)/i;

export function getSafeReturnTo(value: string | null, role?: UserRole): string {
  if (value === null || value.length > 2_048 || !value.startsWith('/') || value.startsWith('//')) {
    return '/dashboard';
  }

  try {
    const target = new URL(value, 'https://skyroute.local');
    if (target.origin !== 'https://skyroute.local' || target.hash.length > 0) return '/dashboard';
    if ([...target.searchParams.keys()].some((key) => sensitiveQueryKey.test(key))) {
      return '/dashboard';
    }
    if (
      role === 'USER' &&
      (target.pathname === '/admin' || target.pathname.startsWith('/admin/'))
    ) {
      return '/dashboard';
    }
    return `${target.pathname}${target.search}`;
  } catch {
    return '/dashboard';
  }
}
