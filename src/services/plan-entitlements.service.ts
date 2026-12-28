'use server';

import { getServiceRoleClient } from '@/lib/supabase/admin';
import { requireSuperAdmin } from './admin-auth.service';
import {
  PLAN_FEATURE_KEYS,
  PLAN_LIMIT_KEYS,
  type PlanFeatureKey,
  type PlanLimitKey,
} from '@/lib/plan-catalog';

export type LivePlan = {
  id: string;
  name: string;
  limits: Partial<Record<PlanLimitKey, number>>;
  features: Partial<Record<PlanFeatureKey, boolean>>;
  isActive: boolean;
};

function asNumberMap(value: unknown): Partial<Record<PlanLimitKey, number>> {
  if (!value || typeof value !== 'object') return {};
  const next: Partial<Record<PlanLimitKey, number>> = {};
  for (const key of PLAN_LIMIT_KEYS) {
    const raw = (value as Record<string, unknown>)[key];
    if (typeof raw === 'number' && Number.isFinite(raw)) next[key] = raw;
  }
  return next;
}

function asBoolMap(value: unknown): Partial<Record<PlanFeatureKey, boolean>> {
  if (!value || typeof value !== 'object') return {};
  const next: Partial<Record<PlanFeatureKey, boolean>> = {};
  for (const key of PLAN_FEATURE_KEYS) {
    const raw = (value as Record<string, unknown>)[key];
    if (typeof raw === 'boolean') next[key] = raw;
  }
  return next;
}

export async function getLivePlans(): Promise<LivePlan[]> {
  await requireSuperAdmin();
  const supabase = getServiceRoleClient();
  const { data, error } = await supabase
    .from('plans')
    .select('id, name, limits, features, is_active')
    .order('price_monthly', { ascending: true });
  if (error) throw error;

  const order = ['free', 'pro', 'business', 'enterprise'];
  return (data || [])
    .map((row) => ({
      id: String(row.id),
      name: String(row.name || row.id),
      limits: asNumberMap(row.limits),
      features: asBoolMap(row.features),
      isActive: row.is_active !== false,
    }))
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}
