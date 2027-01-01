'use server';

import { revalidatePath } from 'next/cache';
import { getServiceRoleClient } from '@/lib/supabase/admin';
import {
  requireSuperAdmin,
  requireAdminPermission,
  logAdminAction,
} from './admin-auth.service';
import { success, failure } from '@/lib/utils';
import type { ServiceResult } from '@/types';
import {
  isPlanLimitKey,
  normalizePlanLimits,
  type PlanLimitKey,
} from '@/lib/plan-catalog';

export async function getAllLimitOverrides(filters?: {
  shopId?: string;
  active?: boolean;
  limit?: number;
  offset?: number;
  sort?: string;
  dir?: 'asc' | 'desc';
}) {
  await requireSuperAdmin();
  const supabase = getServiceRoleClient();

  let query = supabase
    .from('shop_limit_overrides')
    .select(
      `
      *,
      shop:shops (
        id,
        shop_name,
        gst_number
      )
    `,
      { count: 'exact' }
    );

  const overrideSort: Record<string, string> = {
    shop: 'shop_id',
    limit: 'limit_key',
    value: 'override_value',
    status: 'expires_at',
    expires: 'expires_at',
    reason: 'reason',
  };
  const sortColumn = overrideSort[filters?.sort || ''] || 'created_at';
  const ascending = (filters?.dir || 'desc') === 'asc';
  query = query.order(sortColumn, { ascending, nullsFirst: false });

  if (filters?.shopId) query = query.eq('shop_id', filters.shopId);

  if (filters?.active !== undefined) {
    const now = new Date().toISOString();
    if (filters.active) {
      query = query.or(`expires_at.is.null,expires_at.gte.${now}`);
    } else {
      query = query.lt('expires_at', now);
    }
  }

  if (filters?.limit) query = query.limit(filters.limit);
  if (filters?.offset) {
    query = query.range(
      filters.offset,
      filters.offset + (filters.limit || 50) - 1
    );
  }

  const { data, error, count } = await query;
  if (error) throw error;
  return { data, count };
}

export async function getLimitOverrideById(id: string) {
  await requireSuperAdmin();
  const supabase = getServiceRoleClient();

  const { data, error } = await supabase
    .from('shop_limit_overrides')
    .select(
      `
      *,
      shop:shops (
        id,
        shop_name,
        gst_number
      )
    `
    )
    .eq('id', id)
    .single();

  if (error) throw error;
  return data;
}

function parseLimitValue(value: number): number | null {
  if (!Number.isInteger(value) || value < -1) return null;
  return value;
}

function parseExpiresAt(value?: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Expiry must be a valid date and time');
  }
  return date.toISOString();
}

function revalidateLimits(shopId?: string) {
  revalidatePath('/limits');
  if (shopId) revalidatePath(`/shops/${shopId}`);
}

const PLAN_RANK: Record<string, number> = {
  free: 0,
  pro: 1,
  business: 2,
  enterprise: 3,
};
const PAST_DUE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

type SubscriptionRow = {
  shop_id?: string | null;
  plan_id?: string | null;
  status?: string | null;
  created_at?: string | null;
  current_period_end?: string | null;
};

function isEntitledSubscription(row: SubscriptionRow, now = Date.now()): boolean {
  if (!row.status) return false;
  const end = row.current_period_end ? new Date(row.current_period_end).getTime() : NaN;
  if (!Number.isFinite(end)) return false;
  if (row.status === 'active') return end > now;
  if (row.status === 'past_due') return end + PAST_DUE_GRACE_MS > now;
  return false;
}

function selectBestSubscription(rows: SubscriptionRow[]): SubscriptionRow | null {
  const entitled = rows.filter((row) => isEntitledSubscription(row));
  if (!entitled.length) return null;
  return [...entitled].sort((a, b) => {
    const planDelta = (PLAN_RANK[b.plan_id || 'free'] || 0) - (PLAN_RANK[a.plan_id || 'free'] || 0);
    if (planDelta !== 0) return planDelta;
    const endDelta =
      new Date(b.current_period_end || 0).getTime() - new Date(a.current_period_end || 0).getTime();
    if (endDelta !== 0) return endDelta;
    return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
  })[0];
}

function isActiveOverride(expiresAt: string | null | undefined, now = Date.now()): boolean {
  if (!expiresAt) return true;
  return new Date(expiresAt).getTime() > now;
}

async function resolveEntitledPlanId(
  supabase: ReturnType<typeof getServiceRoleClient>,
  shopId: string
): Promise<{ planId: string; accessNote: string | null }> {
  const { data: owners } = await supabase
    .from('user_shop_roles')
    .select('user_id')
    .eq('shop_id', shopId)
    .eq('role', 'owner');
  const ownerIds = [...new Set((owners || []).map((row) => row.user_id).filter(Boolean))];

  let ownedShopIds = [shopId];
  if (ownerIds.length) {
    const { data: ownerShops } = await supabase
      .from('user_shop_roles')
      .select('shop_id')
      .in('user_id', ownerIds)
      .eq('role', 'owner');
    if (ownerShops?.length) {
      ownedShopIds = [...new Set(ownerShops.map((row) => row.shop_id).filter(Boolean))];
    }
  }

  const { data: subscriptions } = await supabase
    .from('subscriptions')
    .select('shop_id, plan_id, status, created_at, current_period_end')
    .in('shop_id', ownedShopIds)
    .in('status', ['active', 'past_due']);

  const best = selectBestSubscription(subscriptions || []);
  const planId =
    best?.plan_id === 'pro' || best?.plan_id === 'business' || best?.plan_id === 'enterprise'
      ? best.plan_id
      : 'free';

  if (planId !== 'free' && best?.shop_id && best.shop_id !== shopId) {
    const { data: billingShop } = await supabase
      .from('shops')
      .select('shop_name')
      .eq('id', best.shop_id)
      .maybeSingle();
    return {
      planId,
      accessNote: `Paid access comes from ${billingShop?.shop_name || 'another shop'} on the same owner account.`,
    };
  }

  if (planId === 'free') {
    const { data: latest } = await supabase
      .from('subscriptions')
      .select('plan_id, status')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latest?.plan_id && latest.plan_id !== 'free') {
      return {
        planId,
        accessNote: `Latest subscription is ${latest.plan_id} · ${latest.status || 'unknown'}. The shop app is enforcing Starter limits.`,
      };
    }
  }

  return { planId, accessNote: null };
}

export type ShopLimitContext = {
  shopId: string;
  shopName: string;
  planId: string;
  planName: string;
  accessNote: string | null;
  planLimits: Record<PlanLimitKey, number>;
  overrides: Array<{
    id: string;
    limit_key: PlanLimitKey;
    override_value: number;
    reason: string;
    expires_at: string | null;
    active: boolean;
  }>;
};

export async function getShopLimitContext(shopId: string): Promise<ShopLimitContext> {
  await requireSuperAdmin();
  const supabase = getServiceRoleClient();

  const { data: shop, error: shopError } = await supabase
    .from('shops')
    .select('id, shop_name')
    .eq('id', shopId)
    .maybeSingle();
  if (shopError) throw shopError;
  if (!shop) throw new Error('Shop not found');

  const entitled = await resolveEntitledPlanId(supabase, shopId);
  const planId = entitled.planId;

  const [{ data: plan }, { data: overrideRows, error: overrideError }] = await Promise.all([
    supabase.from('plans').select('id, name, limits').eq('id', planId).maybeSingle(),
    supabase
      .from('shop_limit_overrides')
      .select('id, limit_key, override_value, reason, expires_at')
      .eq('shop_id', shopId)
      .order('limit_key'),
  ]);
  if (overrideError) throw overrideError;

  return {
    shopId: shop.id,
    shopName: shop.shop_name || 'Unnamed shop',
    planId,
    planName: plan?.name || planId,
    accessNote: entitled.accessNote,
    planLimits: normalizePlanLimits(plan?.limits),
    overrides: (overrideRows || [])
      .filter((row) => isPlanLimitKey(String(row.limit_key)))
      .map((row) => ({
        id: row.id,
        limit_key: row.limit_key as PlanLimitKey,
        override_value: Number(row.override_value),
        reason: row.reason,
        expires_at: row.expires_at,
        active: isActiveOverride(row.expires_at),
      })),
  };
}

/** Upsert one or more live plan limit keys for a shop. */
export async function createLimitOverride(input: {
  shopId: string;
  limits?: Partial<Record<PlanLimitKey, number>>;
  maxInvoices?: number;
  maxUsers?: number;
  expiresAt?: string;
  reason: string;
  notes?: string;
}): Promise<ServiceResult<unknown>> {
  try {
    const admin = await requireAdminPermission('manage_limits');
    const supabase = getServiceRoleClient();

    const { data: shop } = await supabase
      .from('shops')
      .select('shop_name')
      .eq('id', input.shopId)
      .single();

    const rows: Array<{
      shop_id: string;
      limit_key: string;
      override_value: number;
      reason: string;
      is_temporary: boolean;
      expires_at: string | null;
      created_by: string;
    }> = [];

    const reason =
      input.notes?.trim()
        ? `${input.reason} — ${input.notes.trim()}`
        : input.reason;

    const limits: Partial<Record<PlanLimitKey, number>> = { ...(input.limits || {}) };
    if (input.maxInvoices !== undefined) limits.invoices = input.maxInvoices;
    if (input.maxUsers !== undefined) limits.staff = input.maxUsers;

    for (const [key, raw] of Object.entries(limits)) {
      if (!isPlanLimitKey(key) || raw === undefined) continue;
      const value = parseLimitValue(raw);
      if (value === null) {
        return failure(`${key} must be -1 for unlimited, or a whole number of 0 or more`);
      }
      rows.push({
        shop_id: input.shopId,
        limit_key: key,
        override_value: value,
        reason,
        is_temporary: Boolean(input.expiresAt),
        expires_at: parseExpiresAt(input.expiresAt),
        created_by: admin.id,
      });
    }

    if (rows.length === 0) {
      return failure('Provide at least one limit value');
    }

    const { data: overrides, error } = await supabase
      .from('shop_limit_overrides')
      .upsert(rows, { onConflict: 'shop_id,limit_key' })
      .select();

    if (error) throw error;

    await logAdminAction(
      'limit_updated',
      'shop_limit_override',
      input.shopId,
      {
        shop_name: shop?.shop_name,
        shop_id: input.shopId,
        rows,
      },
      `Limit override for ${shop?.shop_name}: ${input.reason}`
    );

    revalidateLimits(input.shopId);
    return success(overrides);
  } catch (error: unknown) {
    return failure(
      error instanceof Error ? error.message : 'Failed to create limit override'
    );
  }
}

export async function updateLimitOverride(
  id: string,
  input: {
    overrideValue?: number;
    expiresAt?: string | null;
    reason?: string;
  }
): Promise<ServiceResult<void>> {
  try {
    await requireAdminPermission('manage_limits');
    const supabase = getServiceRoleClient();
    const existing = await getLimitOverrideById(id);

    const patch: Record<string, unknown> = {};
    if (input.overrideValue !== undefined) patch.override_value = input.overrideValue;
    if (input.expiresAt !== undefined) {
      patch.expires_at = parseExpiresAt(input.expiresAt);
      patch.is_temporary = Boolean(patch.expires_at);
    }
    if (input.overrideValue !== undefined && parseLimitValue(input.overrideValue) === null) {
      return failure('Override value must be -1 for unlimited, or a whole number of 0 or more');
    }
    if (input.reason !== undefined) patch.reason = input.reason;

    const { error } = await supabase
      .from('shop_limit_overrides')
      .update(patch)
      .eq('id', id);

    if (error) throw error;

    await logAdminAction(
      'limit_updated',
      'shop_limit_override',
      id,
      { shop_id: existing.shop_id, ...patch },
      `Updated limit override ${existing.limit_key}`
    );

    revalidateLimits(existing.shop_id);
    return success(undefined);
  } catch (error: unknown) {
    return failure(
      error instanceof Error ? error.message : 'Failed to update limit override'
    );
  }
}

export async function resetShopLimitOverride(
  shopId: string,
  limitKey: string
): Promise<ServiceResult<void>> {
  try {
    await requireAdminPermission('manage_limits');
    if (!isPlanLimitKey(limitKey)) {
      return failure('Unknown plan limit');
    }
    const supabase = getServiceRoleClient();
    const { data: existing } = await supabase
      .from('shop_limit_overrides')
      .select('id')
      .eq('shop_id', shopId)
      .eq('limit_key', limitKey)
      .maybeSingle();

    if (!existing) return success(undefined);

    const { error } = await supabase
      .from('shop_limit_overrides')
      .delete()
      .eq('id', existing.id);
    if (error) throw error;

    await logAdminAction(
      'limit_removed',
      'shop_limit_override',
      existing.id,
      { shop_id: shopId, limit_key: limitKey },
      `Reset ${limitKey} to the plan default`
    );

    revalidateLimits(shopId);
    return success(undefined);
  } catch (error: unknown) {
    return failure(
      error instanceof Error ? error.message : 'Failed to reset limit override'
    );
  }
}

export async function deleteLimitOverride(id: string): Promise<ServiceResult<void>> {
  try {
    await requireAdminPermission('manage_limits');
    const supabase = getServiceRoleClient();
    const existing = await getLimitOverrideById(id);

    const { error } = await supabase
      .from('shop_limit_overrides')
      .delete()
      .eq('id', id);

    if (error) throw error;

    await logAdminAction(
      'limit_removed',
      'shop_limit_override',
      id,
      {
        shop_id: existing.shop_id,
        limit_key: existing.limit_key,
      },
      `Removed ${existing.limit_key} override`
    );

    revalidateLimits(existing.shop_id);
    return success(undefined);
  } catch (error: unknown) {
    return failure(
      error instanceof Error ? error.message : 'Failed to delete limit override'
    );
  }
}

export async function getLimitStatistics() {
  await requireSuperAdmin();
  const supabase = getServiceRoleClient();
  const { data } = await supabase
    .from('shop_limit_overrides')
    .select('id, expires_at');

  const now = Date.now();
  const total = data?.length || 0;
  const active =
    data?.filter((r) => !r.expires_at || new Date(r.expires_at).getTime() > now)
      .length || 0;

  return { total, active, expired: total - active };
}
