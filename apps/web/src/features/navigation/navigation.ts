import {
  ClipboardList,
  FileText,
  Home,
  LayoutDashboard,
  LogIn,
  MapPinned,
  Plane,
  ShieldCheck,
  ShieldUser,
  UserPlus,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import type { UserRole } from '@web/features/auth/types';

export type NavigationSection = 'ADMINISTRATION' | 'PUBLIC' | 'SETTINGS' | 'WORKSPACE';

export type NavigationItem = Readonly<{
  activeMatch: 'EXACT' | 'PREFIX';
  auth: 'ANONYMOUS' | 'AUTHENTICATED';
  href: string;
  icon: LucideIcon;
  id: string;
  label: string;
  roles: readonly UserRole[];
  section: NavigationSection;
}>;

export const navigationItems: readonly NavigationItem[] = [
  {
    activeMatch: 'EXACT',
    auth: 'ANONYMOUS',
    href: '/login',
    icon: LogIn,
    id: 'sign-in',
    label: 'Sign in',
    roles: [],
    section: 'PUBLIC',
  },
  {
    activeMatch: 'EXACT',
    auth: 'ANONYMOUS',
    href: '/register',
    icon: UserPlus,
    id: 'register',
    label: 'Register',
    roles: [],
    section: 'PUBLIC',
  },
  {
    activeMatch: 'EXACT',
    auth: 'AUTHENTICATED',
    href: '/',
    icon: Home,
    id: 'home',
    label: 'Home',
    roles: ['USER'],
    section: 'WORKSPACE',
  },
  {
    activeMatch: 'EXACT',
    auth: 'AUTHENTICATED',
    href: '/',
    icon: Home,
    id: 'home',
    label: 'Home',
    roles: ['ADMIN'],
    section: 'ADMINISTRATION',
  },
  {
    activeMatch: 'EXACT',
    auth: 'AUTHENTICATED',
    href: '/dashboard',
    icon: LayoutDashboard,
    id: 'dashboard',
    label: 'Dashboard',
    roles: ['USER', 'ADMIN'],
    section: 'WORKSPACE',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/flight-plans',
    icon: ClipboardList,
    id: 'flight-plans',
    label: 'Flight plans',
    roles: ['USER', 'ADMIN'],
    section: 'WORKSPACE',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/drones',
    icon: Plane,
    id: 'drones',
    label: 'Drones',
    roles: ['USER', 'ADMIN'],
    section: 'WORKSPACE',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/flight-logs',
    icon: FileText,
    id: 'flight-logs',
    label: 'Flight logs',
    roles: ['USER', 'ADMIN'],
    section: 'WORKSPACE',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/settings/security',
    icon: ShieldCheck,
    id: 'security',
    label: 'Security',
    roles: ['USER', 'ADMIN'],
    section: 'SETTINGS',
  },
  {
    activeMatch: 'EXACT',
    auth: 'AUTHENTICATED',
    href: '/admin',
    icon: ShieldUser,
    id: 'admin-overview',
    label: 'Overview',
    roles: ['ADMIN'],
    section: 'ADMINISTRATION',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/admin/users',
    icon: Users,
    id: 'admin-users',
    label: 'Users',
    roles: ['ADMIN'],
    section: 'ADMINISTRATION',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/admin/drone-models',
    icon: Plane,
    id: 'admin-drone-models',
    label: 'Drone models',
    roles: ['ADMIN'],
    section: 'ADMINISTRATION',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/admin/restricted-zones',
    icon: MapPinned,
    id: 'admin-restricted-zones',
    label: 'Restricted zones',
    roles: ['ADMIN'],
    section: 'ADMINISTRATION',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/admin/safety-rules',
    icon: ClipboardList,
    id: 'admin-safety-rules',
    label: 'Safety rules',
    roles: ['ADMIN'],
    section: 'ADMINISTRATION',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/admin/audit',
    icon: FileText,
    id: 'admin-audit',
    label: 'Audit log',
    roles: ['ADMIN'],
    section: 'ADMINISTRATION',
  },
];

export function getAnonymousNavigation(): readonly NavigationItem[] {
  return navigationItems.filter((item) => item.auth === 'ANONYMOUS');
}

export function getNavigationForRole(
  role: UserRole,
  sections?: readonly NavigationSection[],
): readonly NavigationItem[] {
  return navigationItems.filter(
    (item) =>
      item.auth === 'AUTHENTICATED' &&
      item.roles.includes(role) &&
      (sections === undefined || sections.includes(item.section)),
  );
}

export function isNavigationItemActive(item: NavigationItem, pathname: string): boolean {
  return (
    pathname === item.href ||
    (item.activeMatch === 'PREFIX' && pathname.startsWith(`${item.href}/`))
  );
}
