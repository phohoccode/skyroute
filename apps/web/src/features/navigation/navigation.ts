import {
  ClipboardList,
  FileText,
  LayoutDashboard,
  Plane,
  ShieldCheck,
  ShieldUser,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import type { UserRole } from '@web/features/auth/types';

export type NavigationItem = Readonly<{
  href: string;
  icon: LucideIcon;
  label: string;
  roles: readonly UserRole[];
}>;

export const navigationItems: readonly NavigationItem[] = [
  {
    href: '/flight-plans',
    icon: ClipboardList,
    label: 'Flight plans',
    roles: ['USER', 'ADMIN'],
  },
  {
    href: '/drones',
    icon: Plane,
    label: 'Drones',
    roles: ['USER', 'ADMIN'],
  },
  {
    href: '/flight-logs',
    icon: FileText,
    label: 'Flight Logs',
    roles: ['USER', 'ADMIN'],
  },
  {
    href: '/dashboard',
    icon: LayoutDashboard,
    label: 'Workspace',
    roles: ['USER', 'ADMIN'],
  },
  {
    href: '/settings/security',
    icon: ShieldCheck,
    label: 'Security',
    roles: ['USER', 'ADMIN'],
  },
  {
    href: '/admin',
    icon: ShieldUser,
    label: 'Administration',
    roles: ['ADMIN'],
  },
];

export function getNavigationForRole(role: UserRole): readonly NavigationItem[] {
  return navigationItems.filter((item) => item.roles.includes(role));
}
