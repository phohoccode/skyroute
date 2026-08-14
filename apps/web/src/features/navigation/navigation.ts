import {
  ClipboardList,
  FileText,
  FileStack,
  Home,
  LayoutDashboard,
  LogIn,
  MapPinned,
  Plane,
  ShieldCheck,
  ShieldAlert,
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
    label: 'Đăng nhập',
    roles: [],
    section: 'PUBLIC',
  },
  {
    activeMatch: 'EXACT',
    auth: 'ANONYMOUS',
    href: '/register',
    icon: UserPlus,
    id: 'register',
    label: 'Đăng ký',
    roles: [],
    section: 'PUBLIC',
  },
  {
    activeMatch: 'EXACT',
    auth: 'AUTHENTICATED',
    href: '/',
    icon: Home,
    id: 'home',
    label: 'Trang chủ',
    roles: ['USER', 'ADMIN'],
    section: 'WORKSPACE',
  },
  {
    activeMatch: 'EXACT',
    auth: 'AUTHENTICATED',
    href: '/dashboard',
    icon: LayoutDashboard,
    id: 'dashboard',
    label: 'Tổng quan',
    roles: ['USER', 'ADMIN'],
    section: 'WORKSPACE',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/flight-plans',
    icon: ClipboardList,
    id: 'flight-plans',
    label: 'Kế hoạch bay',
    roles: ['USER', 'ADMIN'],
    section: 'WORKSPACE',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/flight-plan-templates',
    icon: FileStack,
    id: 'flight-plan-templates',
    label: 'Mẫu kế hoạch',
    roles: ['USER', 'ADMIN'],
    section: 'WORKSPACE',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/drones',
    icon: Plane,
    id: 'drones',
    label: 'Drone',
    roles: ['USER', 'ADMIN'],
    section: 'WORKSPACE',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/flight-logs',
    icon: FileText,
    id: 'flight-logs',
    label: 'Nhật ký chuyến bay',
    roles: ['USER', 'ADMIN'],
    section: 'WORKSPACE',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/settings/security',
    icon: ShieldCheck,
    id: 'security',
    label: 'Tài khoản',
    roles: ['USER', 'ADMIN'],
    section: 'SETTINGS',
  },
  {
    activeMatch: 'EXACT',
    auth: 'AUTHENTICATED',
    href: '/admin',
    icon: ShieldUser,
    id: 'admin-overview',
    label: 'Tổng quan',
    roles: ['ADMIN'],
    section: 'ADMINISTRATION',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/admin/users',
    icon: Users,
    id: 'admin-users',
    label: 'Người dùng',
    roles: ['ADMIN'],
    section: 'ADMINISTRATION',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/admin/drone-models',
    icon: Plane,
    id: 'admin-drone-models',
    label: 'Mẫu drone',
    roles: ['ADMIN'],
    section: 'ADMINISTRATION',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/admin/restricted-zones',
    icon: MapPinned,
    id: 'admin-restricted-zones',
    label: 'Khu vực hạn chế',
    roles: ['ADMIN'],
    section: 'ADMINISTRATION',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/admin/safety-rules',
    icon: ClipboardList,
    id: 'admin-safety-rules',
    label: 'Quy tắc an toàn',
    roles: ['ADMIN'],
    section: 'ADMINISTRATION',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/admin/flight-plan-template-moderation',
    icon: ShieldAlert,
    id: 'admin-template-moderation',
    label: 'Kiểm duyệt mẫu',
    roles: ['ADMIN'],
    section: 'ADMINISTRATION',
  },
  {
    activeMatch: 'PREFIX',
    auth: 'AUTHENTICATED',
    href: '/admin/audit',
    icon: FileText,
    id: 'admin-audit',
    label: 'Nhật ký kiểm toán',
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
