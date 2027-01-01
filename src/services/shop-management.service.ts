'use server';

import { revalidatePath } from 'next/cache';
import { getServiceRoleClient } from '@/lib/supabase/admin';
import { ilikeAny } from '@/lib/postgrest-filter';
import { sortRows } from '@/lib/table-sort';
import { requireAdminPermission, requireSuperAdmin, logAdminAction } from './admin-auth.service';
import { revokeUsersWithoutLiveShop } from '@/lib/auth-sessions';
import { success, failure } from '@/lib/utils';
import type { ServiceResult, Shop } from '@/types';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface ShopSuspensionInput {
  shopId: string;
  reason: string;
  notes?: string;
}

const SHOP_SELECT = `
      *,
      subscriptions (
        plan_id,
        status,
        current_period_start,
        current_period_end
      )
    `;

function laterIso(current: string | null | undefined, next: string | null | undefined) {
  if (!next) return current ?? null;
  if (!current) return next;
  return new Date(next).getTime() > new Date(current).getTime() ? next : current;
}

async function fetchShopScopedRows(
  supabase: SupabaseClient,
  table: 'invoices' | 'audit_logs' | 'usage_events',
  shopIds: string[]
) {
  const rows: { shop_id: string | null; created_at: string }[] = [];
  const size = 1000;
  for (let from = 0; from < 20000; from += size) {
    const { data, error } = await supabase
      .from(table)
      .select('shop_id, created_at')
      .in('shop_id', shopIds)
      .order('created_at', { ascending: false })
      .range(from, from + size - 1);
    if (error) throw error;
    const batch = (data || []) as { shop_id: string | null; created_at: string }[];
    rows.push(...batch);
    if (batch.length < size) break;
  }
  return rows;
}

async function attachLastActive(supabase: SupabaseClient, shops: Shop[]): Promise<Shop[]> {
  if (shops.length === 0) return shops;

  const shopIds = shops.map((shop) => shop.id);
  const lastByShop = new Map<string, string | null>();
  for (const shop of shops) {
    lastByShop.set(shop.id, shop.last_activity_at ?? null);
  }

  const [{ data: roles, error: rolesError }, invoices, audits, usage] = await Promise.all([
    supabase.from('user_shop_roles').select('shop_id, user_id').in('shop_id', shopIds),
    fetchShopScopedRows(supabase, 'invoices', shopIds),
    fetchShopScopedRows(supabase, 'audit_logs', shopIds),
    fetchShopScopedRows(supabase, 'usage_events', shopIds),
  ]);
  if (rolesError) throw rolesError;

  const signInByUser = new Map<string, string | null>();
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    for (const user of data.users) {
      signInByUser.set(user.id, user.last_sign_in_at ?? null);
    }
    if (data.users.length < 200) break;
  }

  for (const role of roles || []) {
    const shopId = role.shop_id as string;
    lastByShop.set(shopId, laterIso(lastByShop.get(shopId), signInByUser.get(role.user_id as string)));
  }

  for (const row of [...invoices, ...audits, ...usage]) {
    if (!row.shop_id) continue;
    lastByShop.set(row.shop_id, laterIso(lastByShop.get(row.shop_id), row.created_at));
  }

  return shops.map((shop) => ({
    ...shop,
    last_active_at: lastByShop.get(shop.id) ?? null,
  }));
}

function applyShopFilters<T extends { eq: Function; or: Function }>(
  query: T,
  filters?: {
    status?: 'active' | 'suspended' | 'all';
    search?: string;
  }
) {
  let next = query;
  if (filters?.status === 'suspended') {
    next = next.eq('is_suspended', true);
  } else if (filters?.status === 'active') {
    next = next.eq('is_suspended', false);
  }
  if (filters?.search) {
    const filter = ilikeAny(['shop_name', 'phone_number', 'email'], filters.search);
    if (filter) next = next.or(filter);
  }
  return next;
}

/**
 * Get all shops with admin view (no RLS filtering)
 */
export async function getAllShops(filters?: {
  status?: 'active' | 'suspended' | 'all';
  plan?: string;
  search?: string;
  limit?: number;
  offset?: number;
  sort?: string;
  dir?: 'asc' | 'desc';
}) {
  await requireSuperAdmin();
  const supabase = getServiceRoleClient();

  const sortColumns: Record<string, string> = {
    shop: 'shop_name',
    contact: 'phone_number',
    status: 'is_suspended',
    health: 'health_score',
    created: 'created_at',
  };
  const sortByLastActive = filters?.sort === 'last_active';
  const sortColumn = sortColumns[filters?.sort || ''] || 'created_at';
  const ascending = (filters?.dir || (sortColumn === 'shop_name' || sortColumn === 'phone_number' ? 'asc' : 'desc')) === 'asc';
  const limit = Math.min(Math.max(filters?.limit ?? 50, 1), 200);
  const offset = Math.max(filters?.offset ?? 0, 0);

  if (sortByLastActive) {
    const shops: Shop[] = [];
    let total = 0;
    const size = 1000;
    for (let from = 0; from < 10000; from += size) {
      let query = supabase.from('shops').select(SHOP_SELECT, { count: 'exact' });
      query = applyShopFilters(query, filters);
      const { data, error, count } = await query
        .order('created_at', { ascending: false })
        .range(from, from + size - 1);
      if (error) throw error;
      total = count || 0;
      shops.push(...((data || []) as Shop[]));
      if (!data || data.length < size) break;
    }

    const withActivity = await attachLastActive(supabase, shops);
    const sorted = sortRows(
      withActivity,
      (shop) => (shop.last_active_at ? new Date(shop.last_active_at).getTime() : null),
      filters?.dir === 'asc' ? 'asc' : 'desc'
    );
    return { shops: sorted.slice(offset, offset + limit), total };
  }

  let query = supabase
    .from('shops')
    .select(SHOP_SELECT, { count: 'exact' })
    .order(sortColumn, { ascending, nullsFirst: false });

  query = applyShopFilters(query, filters);
  query = query.range(offset, offset + limit - 1);

  const { data, error, count } = await query;

  if (error) throw error;

  return { shops: await attachLastActive(supabase, (data || []) as Shop[]), total: count || 0 };
}

export async function searchShops(query: string): Promise<{ id: string; name: string }[]> {
  await requireSuperAdmin();
  if (query.trim().length < 2) return [];
  const filter = ilikeAny(['shop_name', 'phone_number', 'email'], query);
  if (!filter) return [];
  const supabase = getServiceRoleClient();
  const { data, error } = await supabase
    .from('shops')
    .select('id, shop_name')
    .or(filter)
    .order('shop_name')
    .limit(8);
  if (error) throw error;
  return (data || []).map((row) => ({
    id: row.id as string,
    name: (row.shop_name as string) || 'Unnamed shop',
  }));
}

/**
 * Get single shop details
 */
export async function getShopById(shopId: string) {
  await requireSuperAdmin();
  const supabase = getServiceRoleClient();

  const { data, error } = await supabase
    .from('shops')
    .select(`
      *,
      subscriptions (
        *
      )
    `)
    .eq('id', shopId)
    .single();

  if (error) throw error;
  return data;
}

/**
 * Suspend a shop (blocks all access)
 */
export async function suspendShop(
  input: ShopSuspensionInput
): Promise<ServiceResult<{ sessionsRevoked: number; sessionsFailed: number }>> {
  try {
    const admin = await requireAdminPermission('manage_shops');
    const supabase = getServiceRoleClient();

    // Get shop details for audit log
    const { data: shop } = await supabase
      .from('shops')
      .select('shop_name')
      .eq('id', input.shopId)
      .single();

    // Update shop
    const { error: updateError } = await supabase
      .from('shops')
      .update({
        is_suspended: true,
        suspension_reason: input.reason,
        suspended_at: new Date().toISOString(),
        suspended_by: admin.id,
        health_score: 0,
      })
      .eq('id', input.shopId);

    if (updateError) throw updateError;

    const { data: members } = await supabase
      .from('user_shop_roles')
      .select('user_id')
      .eq('shop_id', input.shopId)
      .eq('is_active', true);
    const sessions = await revokeUsersWithoutLiveShop(
      (members || []).map((row) => row.user_id as string),
      input.shopId
    );

    // Log suspension
    await supabase.from('shop_suspensions').insert({
      shop_id: input.shopId,
      suspended_by: admin.id,
      reason: input.reason,
      notes: input.notes,
    });

    // Audit trail
    await logAdminAction(
      'shop_suspended',
      'shop',
      input.shopId,
      { 
        shop_name: shop?.shop_name,
        reason: input.reason, 
        notes: input.notes,
        sessions_revoked: sessions.revoked,
        sessions_failed: sessions.failed,
      },
      input.reason
    );

    revalidatePath('/shops');
    revalidatePath(`/shops/${input.shopId}`);

    return success({
      sessionsRevoked: sessions.revoked,
      sessionsFailed: sessions.failed,
    });
  } catch (error) {
    console.error('Suspend shop error:', error);
    return failure(error instanceof Error ? error.message : 'Failed to suspend shop');
  }
}

/**
 * Unsuspend a shop (restore access)
 */
export async function unsuspendShop(shopId: string, notes?: string): Promise<ServiceResult<void>> {
  try {
    const admin = await requireAdminPermission('manage_shops');
    const supabase = getServiceRoleClient();

    // Get shop details
    const { data: shop } = await supabase
      .from('shops')
      .select('shop_name, health_score')
      .eq('id', shopId)
      .single();

    // Update shop
    const { error: updateError } = await supabase
      .from('shops')
      .update({
        is_suspended: false,
        suspension_reason: null,
        suspended_at: null,
        suspended_by: null,
        health_score: shop?.health_score || 1.0,
      })
      .eq('id', shopId);

    if (updateError) throw updateError;

    // Update suspension record
    await supabase
      .from('shop_suspensions')
      .update({
        unsuspended_at: new Date().toISOString(),
        unsuspended_by: admin.id,
      })
      .eq('shop_id', shopId)
      .is('unsuspended_at', null);

    // Audit trail
    await logAdminAction(
      'shop_unsuspended',
      'shop',
      shopId,
      { shop_name: shop?.shop_name, notes },
      'Shop access restored'
    );

    // TODO: Send email to shop owner

    revalidatePath('/shops');
    revalidatePath(`/shops/${shopId}`);
    
    return success(undefined);
  } catch (error) {
    console.error('Unsuspend shop error:', error);
    return failure(error instanceof Error ? error.message : 'Failed to unsuspend shop');
  }
}

/**
 * Get shop activity summary
 */
export async function getShopActivity(shopId: string) {
  await requireSuperAdmin();
  const supabase = getServiceRoleClient();

  const { data, error } = await supabase.rpc('get_shop_activity', {
    p_shop_id: shopId
  });

  if (error) {
    // Fallback if function doesn't exist
    const [invoices, customers, users] = await Promise.all([
      supabase.from('invoices').select('id, created_at').eq('shop_id', shopId).limit(10),
      supabase.from('customers').select('id').eq('shop_id', shopId),
      supabase.from('user_shop_roles').select('user_id').eq('shop_id', shopId),
    ]);

    return {
      recent_invoices_count: invoices.data?.length || 0,
      total_customers: customers.data?.length || 0,
      total_users: users.data?.length || 0,
    };
  }

  return data;
}

/**
 * Update shop health score
 */
export async function updateShopHealthScore(shopId: string): Promise<ServiceResult<number>> {
  try {
    await requireAdminPermission('manage_shops');
    const supabase = getServiceRoleClient();

    const { data, error } = await supabase.rpc('update_shop_health_score', {
      shop_uuid: shopId
    });

    if (error) throw error;

    revalidatePath(`/shops/${shopId}`);
    
    return success(data);
  } catch (error) {
    return failure(error instanceof Error ? error.message : 'Failed to update health score');
  }
}

/**
 * Get platform-wide shop statistics
 */
export async function getShopStatistics() {
  await requireSuperAdmin();
  const supabase = getServiceRoleClient();

  const { data: shops } = await supabase
    .from('shops')
    .select('id, is_suspended, created_at');

  if (!shops) return null;

  const total = shops.length;
  const active = shops.filter(s => !s.is_suspended).length;
  const suspended = shops.filter(s => s.is_suspended).length;
  
  // New shops in last 30 days
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const newShops = shops.filter(s => new Date(s.created_at) > thirtyDaysAgo).length;

  return {
    total,
    active,
    suspended,
    newShops,
    activePercentage: total > 0 ? (active / total) * 100 : 0,
  };
}
