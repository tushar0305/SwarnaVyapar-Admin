'use server';

import { cache } from 'react';
import { redirect } from 'next/navigation';
import { cookies, headers } from 'next/headers';
import { createServerClient } from '@/lib/supabase/server';
import { getServiceRoleClient } from '@/lib/supabase/admin';
import { ilikeAny } from '@/lib/postgrest-filter';
import {
  ADMIN_SESSION_COOKIE,
  clientIp,
  isAdminAuthBypassed,
  sessionSigningSecret,
  signAdminSession,
} from '@/lib/admin-security';
import {
  LOCAL_BYPASS_ADMIN_ID,
  auditTargetId,
  isLocalBypassAdminId,
} from '@/lib/admin-ids';
import type { SuperAdmin } from '@/types';
import { canManageSales, isSalesOnly, SALES_HOME } from '@/lib/admin-access';

const BYPASS_PERMISSIONS = {
  manage_shops: true,
  manage_users: true,
  manage_limits: true,
  manage_features: true,
  view_analytics: true,
  system_settings: true,
} as const;

async function bypassAdmin(): Promise<SuperAdmin> {
  const supabase = getServiceRoleClient();
  const { data } = await supabase
    .from('super_admins')
    .select('*')
    .eq('is_active', true)
    .limit(1)
    .maybeSingle();
  if (data) return data as SuperAdmin;
  return {
    id: LOCAL_BYPASS_ADMIN_ID,
    user_id: LOCAL_BYPASS_ADMIN_ID,
    name: 'Local bypass',
    email: 'dev@localhost',
    permissions: { ...BYPASS_PERMISSIONS },
    is_active: true,
    mfa_enabled: false,
    last_login_at: null,
    created_at: new Date().toISOString(),
  };
}

/**
 * Any signed-in admin account, including sales-only accounts.
 * Use only for the shell, sign-in, and audit logging.
 */
export const getCurrentAdmin = cache(async (): Promise<SuperAdmin> => {
  if (isAdminAuthBypassed()) return bypassAdmin();

  const supabase = await createServerClient();

  // Proxy already refreshed cookies. getClaims verifies the JWT without a
  // second refresh race against the single-use refresh token.
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId =
    !claimsError && typeof claimsData?.claims?.sub === 'string'
      ? claimsData.claims.sub
      : null;

  if (!userId) {
    redirect('/login');
  }

  const { data: admin, error } = await supabase
    .from('super_admins')
    .select('*')
    .eq('user_id', userId)
    .eq('is_active', true)
    .single();

  if (error || !admin) {
    redirect('/unauthorized');
  }

  return admin as SuperAdmin;
});

/** Core admin access. Sales-only accounts are sent back to their own workspace. */
export async function requireSuperAdmin(): Promise<SuperAdmin> {
  const admin = await getCurrentAdmin();
  if (isSalesOnly(admin.permissions)) redirect(SALES_HOME);
  return admin;
}

/** Read access to leads, discovery, and inquiries. */
export async function requireSalesReader(): Promise<SuperAdmin> {
  return getCurrentAdmin();
}

/** Write access to leads, discovery, and inquiries. */
export async function requireSalesAdmin(): Promise<SuperAdmin> {
  const admin = await getCurrentAdmin();
  if (!canManageSales(admin.permissions)) redirect('/unauthorized');
  return admin;
}

const SESSION_COOKIE = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
};

/**
 * Issue the signed idle-timeout cookie after a successful super-admin login.
 * Does not redirect — login is a client form and must get a normal action result.
 */
export async function stampAdminSession(): Promise<void> {
  const secret = sessionSigningSecret();
  if (!secret) return;

  const supabase = await createServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId =
    !claimsError && typeof claimsData?.claims?.sub === 'string'
      ? claimsData.claims.sub
      : null;
  if (!userId) {
    throw new Error('Session was not established. Try signing in again.');
  }

  const { data: admin } = await supabase
    .from('super_admins')
    .select('id')
    .eq('user_id', userId)
    .eq('is_active', true)
    .maybeSingle();
  if (!admin) {
    throw new Error('You do not have super admin access');
  }

  await getServiceRoleClient()
    .from('super_admins')
    .update({ last_login_at: new Date().toISOString() })
    .eq('id', admin.id);

  const jar = await cookies();
  jar.set(ADMIN_SESSION_COOKIE, await signAdminSession(Date.now(), secret), {
    ...SESSION_COOKIE,
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearAdminSession(): Promise<void> {
  const jar = await cookies();
  jar.set(ADMIN_SESSION_COOKIE, '', { ...SESSION_COOKIE, maxAge: 0 });
}

export async function checkAdminPermission(
  permission: keyof SuperAdmin['permissions']
): Promise<boolean> {
  const admin = await requireSuperAdmin();
  return admin.permissions?.[permission] === true;
}

/** Fail closed: redirect instead of throwing a 500. */
export async function requireAdminPermission(
  permission: keyof SuperAdmin['permissions']
): Promise<SuperAdmin> {
  const admin = await requireSuperAdmin();
  if (admin.permissions?.[permission] !== true) {
    redirect('/unauthorized');
  }
  return admin;
}

/** For server actions that return a result instead of navigating. */
export async function assertAdminPermission(
  permission: keyof SuperAdmin['permissions']
): Promise<SuperAdmin> {
  const admin = await requireSuperAdmin();
  if (admin.permissions?.[permission] !== true) {
    throw new Error('Unauthorized');
  }
  return admin;
}

export async function assertAnyAdminPermission(
  permissions: Array<keyof SuperAdmin['permissions']>
): Promise<SuperAdmin> {
  const admin = await requireSuperAdmin();
  if (!permissions.some((permission) => admin.permissions?.[permission] === true)) {
    throw new Error('Unauthorized');
  }
  return admin;
}

export async function logAdminAction(
  action: string,
  targetType: string | null,
  targetId: string | null,
  changes: Record<string, unknown>,
  reason?: string
): Promise<void> {
  const admin = await getCurrentAdmin();
  const bypass = isLocalBypassAdminId(admin.id);

  const h = await headers();
  const ip = clientIp(h) || null;
  const ua = h.get('user-agent');

  // Local bypass has no super_admins row (user_id FK). Store actor on the row.
  const supabase = getServiceRoleClient();
  const { error } = await supabase.from('super_admin_audit_log').insert({
    admin_id: bypass ? null : admin.id,
    action,
    target_type: targetType,
    target_id: auditTargetId(targetId),
    changes: {
      ...changes,
      ...(bypass
        ? { actor: 'local_bypass', actor_name: admin.name, actor_email: admin.email }
        : {}),
      ...(targetId && !auditTargetId(targetId) ? { target_key: targetId } : {}),
    },
    reason,
    ip_address: ip || null,
    user_agent: ua,
  });
  if (error) {
    console.error('Failed to write admin audit log:', error.message);
  }
}

export async function getAuditLog(filters?: {
  adminId?: string;
  targetType?: string;
  targetId?: string;
  action?: string;
  fromDate?: string;
  toDate?: string;
  search?: string;
  limit?: number;
  offset?: number;
  sort?: string;
  dir?: 'asc' | 'desc';
}) {
  await requireAdminPermission('system_settings');
  const supabase = getServiceRoleClient();

  let query = supabase
    .from('super_admin_audit_log')
    .select(
      `
      *,
      admin:super_admins!admin_id (
        name,
        email
      )
    `,
      { count: 'exact' }
    );

  const auditSort: Record<string, string> = {
    timestamp: 'created_at',
    action: 'action',
    target: 'target_type',
    details: 'reason',
    admin: 'admin_id',
  };
  const sortColumn = auditSort[filters?.sort || ''] || 'created_at';
  const ascending = (filters?.dir || 'desc') === 'asc';
  query = query.order(sortColumn, { ascending, nullsFirst: false });

  if (filters?.adminId) query = query.eq('admin_id', filters.adminId);
  if (filters?.targetType) query = query.eq('target_type', filters.targetType);
  if (filters?.targetId) query = query.eq('target_id', filters.targetId);
  if (filters?.action) query = query.eq('action', filters.action);
  if (filters?.fromDate) query = query.gte('created_at', filters.fromDate);
  if (filters?.toDate) query = query.lte('created_at', filters.toDate);
  if (filters?.search) {
    const filter = ilikeAny(['reason', 'action'], filters.search);
    if (filter) query = query.or(filter);
  }
  const limit = Math.min(Math.max(filters?.limit ?? 50, 1), 200);
  const offset = Math.max(filters?.offset ?? 0, 0);
  query = query.range(offset, offset + limit - 1);

  const { data, error, count } = await query;
  if (error) throw error;
  return { data, count };
}
