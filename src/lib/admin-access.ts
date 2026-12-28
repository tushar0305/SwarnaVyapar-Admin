import type { AdminPermissions } from '@/types';

type Permissions = Partial<AdminPermissions> | null | undefined;

const CORE_PERMISSIONS = [
  'manage_shops',
  'manage_users',
  'manage_limits',
  'manage_features',
  'view_analytics',
  'system_settings',
] as const;

export const SALES_HOME = '/leads';

/** A sales-only account has manage_sales and none of the core admin permissions. */
export function isSalesOnly(permissions: Permissions): boolean {
  if (permissions?.manage_sales !== true) return false;
  return !CORE_PERMISSIONS.some((key) => permissions[key] === true);
}

export function canManageSales(permissions: Permissions): boolean {
  return permissions?.manage_sales === true || permissions?.manage_users === true;
}

export function isSalesPath(pathname: string): boolean {
  return pathname === SALES_HOME || pathname.startsWith(`${SALES_HOME}/`);
}
