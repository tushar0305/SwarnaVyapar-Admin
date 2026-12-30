'use server';

import { revalidatePath } from 'next/cache';
import { getServiceRoleClient } from '@/lib/supabase/admin';
import {
  requireSuperAdmin,
  requireAdminPermission,
  logAdminAction,
  assertAnyAdminPermission,
} from './admin-auth.service';
import { planMonthlyPrice } from '@/lib/plan-prices';
import { daysUntil, isEntitledSubscription } from '@/lib/subscription-entitlement';

interface SubscriptionFilters {
  shopId?: string;
  status?: string;
  planId?: string;
}

export async function getAllSubscriptions(filters?: SubscriptionFilters) {
  await requireAdminPermission('view_analytics');
  const supabase = getServiceRoleClient();

  let query = supabase
    .from('subscriptions')
    .select(
      `
      id,
      shop_id,
      plan_id,
      status,
      razorpay_subscription_id,
      current_period_start,
      current_period_end,
      cancel_at_period_end,
      created_at,
      updated_at,
      shop:shops(id, shop_name, email)
    `
    )
    .order('created_at', { ascending: false });

  if (filters?.shopId) query = query.eq('shop_id', filters.shopId);
  if (filters?.status) query = query.eq('status', filters.status);
  if (filters?.planId) query = query.eq('plan_id', filters.planId);

  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map((row) => ({
    ...row,
    shop: (Array.isArray(row.shop) ? (row.shop[0] ?? null) : row.shop) as {
      id: string;
      shop_name: string;
      email: string | null;
    } | null,
  }));
}

export async function getSubscriptionById(subscriptionId: string) {
  await requireAdminPermission('view_analytics');
  const supabase = getServiceRoleClient();

  const { data, error } = await supabase
    .from('subscriptions')
    .select(
      `
      *,
      shop:shops(id, shop_name, email, phone_number)
    `
    )
    .eq('id', subscriptionId)
    .single();

  if (error) throw error;
  return data;
}

export async function updateSubscription(
  subscriptionId: string,
  updates: {
    plan_id?: 'free' | 'pro' | 'business' | 'enterprise';
    status?: 'active' | 'past_due' | 'canceled' | 'trialing' | 'unpaid';
    cancel_at_period_end?: boolean;
  },
  reason?: string
) {
  await assertAnyAdminPermission(['manage_shops', 'system_settings']);
  const supabase = getServiceRoleClient();
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (
    updates.plan_id === 'free' ||
    updates.plan_id === 'pro' ||
    updates.plan_id === 'business' ||
    updates.plan_id === 'enterprise'
  ) {
    patch.plan_id = updates.plan_id;
  }
  if (
    updates.status === 'active' ||
    updates.status === 'past_due' ||
    updates.status === 'canceled' ||
    updates.status === 'trialing' ||
    updates.status === 'unpaid'
  ) {
    patch.status = updates.status;
  }
  if (typeof updates.cancel_at_period_end === 'boolean') {
    patch.cancel_at_period_end = updates.cancel_at_period_end;
  }

  const { data, error } = await supabase
    .from('subscriptions')
    .update(patch)
    .eq('id', subscriptionId)
    .select()
    .single();

  if (error) throw error;

  await logAdminAction(
    'subscription_updated',
    'subscription',
    subscriptionId,
    updates,
    reason || `Updated subscription ${subscriptionId}`
  );

  revalidatePath('/subscriptions');
  revalidatePath('/billing');
  revalidatePath('/overview');
  if (data?.shop_id) revalidatePath(`/shops/${data.shop_id}`);

  return data;
}

export async function cancelSubscription(
  subscriptionId: string,
  reason?: string
) {
  return updateSubscription(
    subscriptionId,
    { status: 'canceled', cancel_at_period_end: false },
    reason || `Cancelled subscription ${subscriptionId}`
  );
}

export async function reactivateSubscription(subscriptionId: string) {
  return updateSubscription(
    subscriptionId,
    { status: 'active', cancel_at_period_end: false },
    `Reactivated subscription ${subscriptionId}`
  );
}

export async function getSubscriptionStatistics() {
  await requireAdminPermission('view_analytics');
  const supabase = getServiceRoleClient();

  const [{ data: subscriptions }, { count: shopCount }] = await Promise.all([
    supabase
      .from('subscriptions')
      .select('id, shop_id, status, plan_id, current_period_end'),
    supabase.from('shops').select('id', { count: 'exact', head: true }),
  ]);

  const rows = subscriptions || [];
  const entitled = rows.filter((row) => isEntitledSubscription(row));
  const shopIds = new Set(rows.map((row) => row.shop_id).filter(Boolean));
  const entitledShopIds = new Set(entitled.map((row) => row.shop_id).filter(Boolean));
  const canceledShopIds = new Set(
    rows.filter((row) => row.status === 'canceled').map((row) => row.shop_id).filter(Boolean)
  );
  for (const shopId of entitledShopIds) canceledShopIds.delete(shopId);

  const byPlanType: Record<string, number> = {};
  let mrr = 0;
  for (const sub of entitled) {
    const plan = sub.plan_id || 'unknown';
    byPlanType[plan] = (byPlanType[plan] || 0) + 1;
    mrr += planMonthlyPrice(sub.plan_id);
  }

  const endingSoon = entitled.filter((row) => {
    const days = daysUntil(row.current_period_end);
    return days != null && days >= 0 && days <= 30;
  }).length;

  return {
    total: rows.length,
    shopsWithRows: shopIds.size,
    shopsWithoutRows: Math.max((shopCount || 0) - shopIds.size, 0),
    active: entitled.length,
    entitledShops: entitledShopIds.size,
    cancelled: rows.filter((s) => s.status === 'canceled').length,
    canceledShops: canceledShopIds.size,
    expired: rows.filter((s) => s.status === 'past_due' || s.status === 'unpaid').length,
    trialing: rows.filter((s) => s.status === 'trialing').length,
    endingSoon,
    mrr,
    byPlanType,
  };
}
