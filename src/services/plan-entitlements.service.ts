'use server';

import { getServiceRoleClient } from '@/lib/supabase/admin';
import { requireSuperAdmin } from './admin-auth.service';
import {
  normalizePlanFeatures,
  normalizePlanLimits,
  type PlanFeatureKey,
  type PlanLimitKey,
} from '@/lib/plan-catalog';

export type LivePlan = {
  id: string;
  name: string;
  limits: Record<PlanLimitKey, number>;
  features: Record<PlanFeatureKey, boolean>;
  isActive: boolean;
};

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
      limits: normalizePlanLimits(row.limits),
      features: normalizePlanFeatures(row.features),
      isActive: row.is_active !== false,
    }))
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}
