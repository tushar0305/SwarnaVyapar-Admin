/**
 * Self-check for the sales-only admin role.
 * Run: npx tsx src/lib/admin-access.selfcheck.ts
 */
import { canManageSales, isSalesOnly, isSalesPath } from './admin-access';

const sales = {
  manage_sales: true,
  manage_shops: false,
  manage_users: false,
  manage_limits: false,
  manage_features: false,
  view_analytics: false,
  system_settings: false,
};

console.assert(isSalesOnly(sales), 'sales account is sales-only');
console.assert(canManageSales(sales), 'sales account can manage sales');
console.assert(!isSalesOnly({ manage_users: true }), 'core admin is not sales-only');
console.assert(canManageSales({ manage_users: true }), 'manage_users keeps sales access');
console.assert(!isSalesOnly({ ...sales, view_analytics: true }), 'mixed account is core admin');
console.assert(!canManageSales({ view_analytics: true }), 'analytics cannot write sales');
console.assert(!isSalesOnly(null), 'missing permissions');
console.assert(isSalesPath('/leads') && isSalesPath('/leads/discover'), 'sales paths');
console.assert(!isSalesPath('/leadsx') && !isSalesPath('/overview'), 'other paths');

console.log('admin-access.selfcheck: ok');
