'use server';

import { getServiceRoleClient } from '@/lib/supabase/admin';
import { requireSuperAdmin, logAdminAction, assertAdminPermission } from './admin-auth.service';
import { isPlanFeatureKey, isPlanLimitKey } from '@/lib/plan-catalog';

interface ShopConfiguration {
  shopId: string;
  settings: {
    general: {
      shopName: string;
      email: string;
      phone: string;
      timezone: string;
      locale: string;
      currency: string;
    };
    branding: {
      logo?: string;
      primaryColor?: string;
      secondaryColor?: string;
      customDomain?: string;
    };
    features: {
      [key: string]: boolean;
    };
    limits: {
      maxUsers: number;
      maxProducts: number;
      maxInvoices: number;
      maxCustomers: number;
    };
    notifications: {
      emailEnabled: boolean;
      smsEnabled: boolean;
      pushEnabled: boolean;
    };
  };
}

function asBoolMap(rows: Array<{ feature_key: string; is_enabled: boolean }> | null) {
  const features: Record<string, boolean> = {};
  for (const row of rows || []) features[row.feature_key] = row.is_enabled;
  return features;
}

/**
 * Get shop configuration from live shop, catalogue, domain, and override tables.
 */
export async function getShopConfiguration(shopId: string): Promise<ShopConfiguration> {
  await requireSuperAdmin();
  const supabase = getServiceRoleClient();

  const { data: shop } = await supabase
    .from('shops')
    .select('id, shop_name, email, phone_number, logo_url')
    .eq('id', shopId)
    .single();

  if (!shop) throw new Error('Shop not found');

  const [{ data: catalogue }, { data: domain }, { data: limitRows }, { data: featureRows }] =
    await Promise.all([
      supabase
        .from('catalogue_settings')
        .select('logo_url, primary_color, shop_display_name')
        .eq('shop_id', shopId)
        .maybeSingle(),
      supabase
        .from('shop_domains')
        .select('domain, status')
        .eq('shop_id', shopId)
        .eq('status', 'active')
        .maybeSingle(),
      supabase
        .from('shop_limit_overrides')
        .select('limit_key, override_value, expires_at')
        .eq('shop_id', shopId),
      supabase
        .from('shop_feature_overrides')
        .select('feature_key, is_enabled, expires_at')
        .eq('shop_id', shopId),
    ]);

  const now = Date.now();
  const limits = Object.fromEntries(
    (limitRows || [])
      .filter((row) => !row.expires_at || new Date(row.expires_at).getTime() > now)
      .map((row) => [row.limit_key, row.override_value])
  ) as Record<string, number>;

  return {
    shopId: shop.id,
    settings: {
      general: {
        shopName: shop.shop_name,
        email: shop.email || '',
        phone: shop.phone_number || '',
        timezone: 'Asia/Kolkata',
        locale: 'en-IN',
        currency: 'INR',
      },
      branding: {
        logo: catalogue?.logo_url || shop.logo_url || undefined,
        primaryColor: catalogue?.primary_color || '#D4AF37',
        secondaryColor: '#8b5cf6',
        customDomain: domain?.domain,
      },
      features: asBoolMap(
        (featureRows || []).filter(
          (row) => !row.expires_at || new Date(row.expires_at).getTime() > now
        )
      ),
      limits: {
        maxUsers: limits.staff ?? -1,
        maxProducts: limits.inventory ?? -1,
        maxInvoices: limits.invoices ?? -1,
        maxCustomers: limits.customers ?? -1,
      },
      notifications: {
        emailEnabled: true,
        smsEnabled: false,
        pushEnabled: true,
      },
    },
  };
}

export async function updateShopConfiguration(
  shopId: string,
  updates: Partial<ShopConfiguration['settings']>
) {
  await assertAdminPermission('manage_shops');
  const supabase = getServiceRoleClient();

  if (updates.general) {
    const shopPatch: Record<string, string> = {};
    if (typeof updates.general.shopName === 'string' && updates.general.shopName.trim()) {
      shopPatch.shop_name = updates.general.shopName.trim();
    }
    if (typeof updates.general.email === 'string') shopPatch.email = updates.general.email.trim();
    if (typeof updates.general.phone === 'string') {
      shopPatch.phone_number = updates.general.phone.trim();
    }
    if (Object.keys(shopPatch).length > 0) {
      const { error } = await supabase.from('shops').update(shopPatch).eq('id', shopId);
      if (error) throw error;
    }
  }

  if (updates.branding) {
    await updateShopBranding(shopId, {
      logo: updates.branding.logo,
      primaryColor: updates.branding.primaryColor || '#D4AF37',
      secondaryColor: updates.branding.secondaryColor || '#8b5cf6',
      customDomain: updates.branding.customDomain,
    });
  }

  if (updates.features) {
    await updateShopFeatureAccess(shopId, updates.features);
  }

  if (updates.limits) {
    await updateShopLimits(shopId, updates.limits);
  }

  await logAdminAction(
    'shop_configuration_updated',
    'shop',
    shopId,
    { updates },
    'Updated shop configuration'
  );
}

export async function resetShopConfiguration(shopId: string, reason: string) {
  await assertAdminPermission('manage_shops');
  const supabase = getServiceRoleClient();

  await supabase.from('shop_limit_overrides').delete().eq('shop_id', shopId);
  await supabase.from('shop_feature_overrides').delete().eq('shop_id', shopId);

  await logAdminAction(
    'shop_configuration_reset',
    'shop',
    shopId,
    { reason },
    `Reset shop overrides to plan defaults: ${reason}`
  );
}

export async function updateShopBranding(
  shopId: string,
  branding: {
    logo?: string;
    primaryColor: string;
    secondaryColor: string;
    customDomain?: string;
  }
) {
  await assertAdminPermission('manage_shops');
  const supabase = getServiceRoleClient();

  const cataloguePatch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
    primary_color: branding.primaryColor,
  };
  if (typeof branding.logo === 'string') cataloguePatch.logo_url = branding.logo;

  const { data: existing } = await supabase
    .from('catalogue_settings')
    .select('id')
    .eq('shop_id', shopId)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from('catalogue_settings')
      .update(cataloguePatch)
      .eq('shop_id', shopId);
    if (error) throw error;
  }

  if (typeof branding.logo === 'string') {
    await supabase.from('shops').update({ logo_url: branding.logo }).eq('id', shopId);
  }

  await logAdminAction(
    'shop_branding_updated',
    'shop',
    shopId,
    { branding },
    'Updated shop branding settings'
  );
}

export async function updateShopLocalization(
  shopId: string,
  localization: {
    timezone: string;
    locale: string;
    currency: string;
    dateFormat?: string;
    timeFormat?: string;
  }
) {
  await assertAdminPermission('manage_shops');
  await logAdminAction(
    'shop_localization_updated',
    'shop',
    shopId,
    { localization, note: 'Shops use Asia/Kolkata, en-IN, and INR' },
    'Shop localization is platform-standard'
  );
}

export async function updateShopFeatureAccess(
  shopId: string,
  features: { [key: string]: boolean }
) {
  const admin = await assertAdminPermission('manage_shops');
  const supabase = getServiceRoleClient();

  const rows = Object.entries(features)
    .filter(([key]) => isPlanFeatureKey(key))
    .map(([feature_key, is_enabled]) => ({
      shop_id: shopId,
      feature_key,
      is_enabled,
      created_by: admin.id,
    }));

  if (rows.length > 0) {
    const { error } = await supabase
      .from('shop_feature_overrides')
      .upsert(rows, { onConflict: 'shop_id,feature_key' });
    if (error) throw error;
  }

  await logAdminAction(
    'shop_feature_access_updated',
    'shop',
    shopId,
    { features },
    'Updated shop feature access'
  );
}

export async function updateShopLimits(
  shopId: string,
  limits: {
    maxUsers?: number;
    maxProducts?: number;
    maxInvoices?: number;
    maxCustomers?: number;
  }
) {
  const admin = await assertAdminPermission('manage_shops');
  const supabase = getServiceRoleClient();

  const mapped: Array<[string, number | undefined]> = [
    ['staff', limits.maxUsers],
    ['inventory', limits.maxProducts],
    ['invoices', limits.maxInvoices],
    ['customers', limits.maxCustomers],
  ];

  const rows = mapped
    .filter((entry): entry is [string, number] => typeof entry[1] === 'number')
    .filter(([key]) => isPlanLimitKey(key))
    .map(([limit_key, override_value]) => ({
      shop_id: shopId,
      limit_key,
      override_value,
      reason: 'Admin shop limits',
      is_temporary: false,
      created_by: admin.id,
    }));

  if (rows.length > 0) {
    const { error } = await supabase
      .from('shop_limit_overrides')
      .upsert(rows, { onConflict: 'shop_id,limit_key' });
    if (error) throw error;
  }

  await logAdminAction(
    'shop_limits_updated',
    'shop',
    shopId,
    { limits },
    'Updated shop resource limits'
  );
}

export async function getAllShopsConfigurations() {
  await requireSuperAdmin();
  const supabase = getServiceRoleClient();

  const { data: shops } = await supabase
    .from('shops')
    .select(
      `
      id,
      shop_name,
      email,
      is_active,
      logo_url,
      catalogue_settings (
        public_slug,
        primary_color,
        is_active
      )
    `
    )
    .order('created_at', { ascending: false });

  return shops || [];
}

export async function bulkUpdateShopSettings(
  shopIds: string[],
  settings: {
    timezone?: string;
    locale?: string;
    feature?: { key: string; enabled: boolean };
  }
) {
  await assertAdminPermission('manage_shops');

  if (settings.feature) {
    for (const shopId of shopIds) {
      await updateShopFeatureAccess(shopId, {
        [settings.feature.key]: settings.feature.enabled,
      });
    }
  }

  await logAdminAction(
    'bulk_shop_settings_updated',
    'shop',
    'bulk',
    { shopIds, settings },
    `Bulk updated settings for ${shopIds.length} shops`
  );
}
