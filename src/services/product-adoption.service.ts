'use server';

import { getServiceRoleClient } from '@/lib/supabase/admin';
import { requireAdminPermission } from './admin-auth.service';
import { daysAgoIso, monthStartIst } from '@/lib/usage-period';

export type ProductAdoption = {
  aiQueriesMonth: number;
  scanQueriesMonth: number;
  tryonAssetsReady: number;
  tryonOpens7d: number;
  offersActive: number;
  vouchersIssued: number;
  inventoryWithPhotos: number;
  jewelleryPurchases: number;
  b2bEstimates: number;
  pieceFollowups: number;
  parkedInvoices: number;
};

async function countRows(
  table: string,
  apply?: (query: any) => any
): Promise<number> {
  const supabase = getServiceRoleClient();
  let query = supabase.from(table).select('id', { count: 'exact', head: true });
  if (apply) query = apply(query);
  const { count, error } = await query;
  if (error) return 0;
  return count || 0;
}

async function sumUsageMetric(metric: string, since: string, shopId?: string): Promise<number> {
  const supabase = getServiceRoleClient();
  let from = 0;
  let total = 0;
  while (true) {
    let query = supabase
      .from('usage_events')
      .select('amount')
      .eq('metric', metric)
      .gte('created_at', since)
      .range(from, from + 999);
    if (shopId) query = query.eq('shop_id', shopId);
    const { data, error } = await query;
    if (error) return total;
    const rows = data || [];
    total += rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
    if (rows.length < 1000) break;
    from += 1000;
  }
  return total;
}

export async function getProductAdoptionSnapshot(): Promise<ProductAdoption> {
  await requireAdminPermission('view_analytics');
  const monthStart = monthStartIst();
  const weekAgo = daysAgoIso(7);
  const [
    aiQueriesMonth,
    scanQueriesMonth,
    tryonAssetsReady,
    tryonOpens7d,
    offersActive,
    vouchersIssued,
    inventoryWithPhotos,
    jewelleryPurchases,
    b2bEstimates,
    pieceFollowups,
    parkedInvoices,
  ] = await Promise.all([
    sumUsageMetric('ai_queries', monthStart),
    sumUsageMetric('scan_queries', monthStart),
    countRows('catalogue_tryon_assets', (q) => q.eq('status', 'ready')),
    countRows('catalogue_analytics', (q) =>
      q.eq('view_type', 'tryon_open').gte('created_at', weekAgo)
    ),
    countRows('shop_offers', (q) => q.eq('status', 'active')),
    countRows('shop_vouchers'),
    countRows('inventory_items', (q) =>
      q.not('image_path', 'is', null).is('deleted_at', null)
    ),
    countRows('jewellery_purchases'),
    countRows('b2b_estimates'),
    countRows('piece_followups'),
    countRows('parked_invoices'),
  ]);

  return {
    aiQueriesMonth,
    scanQueriesMonth,
    tryonAssetsReady,
    tryonOpens7d,
    offersActive,
    vouchersIssued,
    inventoryWithPhotos,
    jewelleryPurchases,
    b2bEstimates,
    pieceFollowups,
    parkedInvoices,
  };
}

export async function getShopProductAdoption(shopId: string) {
  await requireAdminPermission('view_analytics');
  const monthStart = monthStartIst();
  const supabase = getServiceRoleClient();
  const [
    aiQueriesMonth,
    scanQueriesMonth,
    catalogueProducts,
    tryonReady,
    tryonOpens,
    offers,
    vouchers,
    photos,
    followups,
    purchases,
    parked,
  ] = await Promise.all([
    sumUsageMetric('ai_queries', monthStart, shopId),
    sumUsageMetric('scan_queries', monthStart, shopId),
    countRows('catalogue_products', (q) => q.eq('shop_id', shopId)),
    countRows('catalogue_tryon_assets', (q) =>
      q.eq('shop_id', shopId).eq('status', 'ready')
    ),
    countRows('catalogue_analytics', (q) =>
      q.eq('shop_id', shopId).eq('view_type', 'tryon_open')
    ),
    countRows('shop_offers', (q) => q.eq('shop_id', shopId)),
    countRows('shop_vouchers', (q) => q.eq('shop_id', shopId)),
    countRows('inventory_items', (q) =>
      q.eq('shop_id', shopId).not('image_path', 'is', null).is('deleted_at', null)
    ),
    countRows('piece_followups', (q) => q.eq('shop_id', shopId)),
    countRows('jewellery_purchases', (q) => q.eq('shop_id', shopId)),
    countRows('parked_invoices', (q) => q.eq('shop_id', shopId)),
  ]);

  const { data: catalogue } = await supabase
    .from('catalogue_settings')
    .select('is_active, public_slug')
    .eq('shop_id', shopId)
    .maybeSingle();

  return {
    aiQueriesMonth,
    scanQueriesMonth,
    catalogueProducts,
    catalogueLive: Boolean(catalogue?.is_active),
    catalogueSlug: catalogue?.public_slug || null,
    tryonReady,
    tryonOpens,
    offers,
    vouchers,
    photos,
    followups,
    purchases,
    parked,
  };
}
