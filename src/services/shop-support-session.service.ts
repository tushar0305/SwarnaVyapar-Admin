'use server';

import { createHash, randomBytes } from 'node:crypto';
import { getServiceRoleClient } from '@/lib/supabase/admin';
import { isUuid } from '@/lib/admin-ids';
import { shopAppOrigin } from '@/lib/shop-app-url';
import { failure, success } from '@/lib/utils';
import type { ServiceResult } from '@/types';
import { assertAdminPermission, logAdminAction } from './admin-auth.service';

const TOKEN_TTL_MS = 2 * 60 * 1000;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Create a one-time link that opens this shop as its owner.
 * The shop app consumes the link, replaces any previous shop session, and
 * ends the session when that window closes.
 */
export async function createShopSupportSession(
  shopId: string
): Promise<ServiceResult<{ url: string; shopName: string }>> {
  try {
    const admin = await assertAdminPermission('manage_shops');
    if (!isUuid(shopId)) return failure('Unknown shop');

    const supabase = getServiceRoleClient();
    const { data: shop, error: shopError } = await supabase
      .from('shops')
      .select('id, shop_name')
      .eq('id', shopId)
      .maybeSingle();
    if (shopError) return failure(shopError.message);
    if (!shop) return failure('Shop not found');

    const { data: owner, error: ownerError } = await supabase
      .from('user_shop_roles')
      .select('user_id')
      .eq('shop_id', shopId)
      .eq('role', 'owner')
      .eq('is_active', true)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (ownerError) return failure(ownerError.message);
    if (!owner?.user_id) return failure('This shop has no active owner to sign in as');

    const { data: ownerUser, error: userError } = await supabase.auth.admin.getUserById(owner.user_id);
    if (userError) return failure(userError.message);
    if (!ownerUser.user?.email) return failure('The shop owner has no email address');

    const { data: adminOwner } = await supabase
      .from('super_admins')
      .select('id')
      .eq('user_id', owner.user_id)
      .eq('is_active', true)
      .maybeSingle();
    if (adminOwner) return failure('This shop owner is an admin account and cannot be opened this way');

    await supabase
      .from('admin_shop_support_sessions')
      .delete()
      .lt('expires_at', new Date().toISOString());

    const token = randomBytes(32).toString('base64url');
    const { error: insertError } = await supabase.from('admin_shop_support_sessions').insert({
      token_hash: hashToken(token),
      shop_id: shopId,
      user_id: owner.user_id,
      admin_id: admin.id,
      expires_at: new Date(Date.now() + TOKEN_TTL_MS).toISOString(),
    });
    if (insertError) return failure(insertError.message);

    await logAdminAction(
      'shop_support_session_created',
      'shop',
      shopId,
      { owner_user_id: owner.user_id },
      `Opened shop profile for ${shop.shop_name}`
    );

    const url = new URL('/auth/support-session', `${shopAppOrigin()}/`);
    url.searchParams.set('token', token);
    return success({ url: url.toString(), shopName: String(shop.shop_name || 'Shop') });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Could not open the shop profile';
    return failure(message);
  }
}
