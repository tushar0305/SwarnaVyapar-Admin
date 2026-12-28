/** Live plan keys used by the product app. Keep in sync with plans.limits / plans.features. */

export const PLAN_LIMIT_KEYS = [
  'invoices',
  'customers',
  'staff',
  'inventory',
  'khatabook',
  'schemes',
  'scheme_enrollments',
  'loans',
  'branches',
  'ai_queries',
  'scan_queries',
  'catalogue_products',
] as const;

export type PlanLimitKey = (typeof PLAN_LIMIT_KEYS)[number];

export const PLAN_LIMIT_LABELS: Record<PlanLimitKey, string> = {
  invoices: 'GST invoices',
  customers: 'Customers',
  staff: 'Staff seats',
  inventory: 'Live inventory',
  khatabook: 'Khata contacts',
  schemes: 'Gold schemes',
  scheme_enrollments: 'Scheme enrollments',
  loans: 'Girvi loans',
  branches: 'Shops / branches',
  ai_queries: 'AI questions / month',
  scan_queries: 'Scan questions / month',
  catalogue_products: 'Catalogue products',
};

export const PLAN_FEATURE_KEYS = [
  'ai_insights',
  'document_scan',
  'custom_branding',
  'priority_support',
  'whatsapp_integration',
  'whatsapp_marketing',
  'gst_export',
  'advanced_analytics',
  'loyalty_program',
  'stock_audit',
  'item_photos',
  'catalogue_pro',
  'catalogue_premium',
  'catalogue_storefront',
  'customer_followups',
  'catalogue_leads',
  'virtual_tryon',
  'buyer_login',
  'google_reviews',
  'loan_management',
  'multi_branch',
] as const;

export type PlanFeatureKey = (typeof PLAN_FEATURE_KEYS)[number];

export const PLAN_FEATURE_LABELS: Record<PlanFeatureKey, string> = {
  ai_insights: 'AI insights',
  document_scan: 'Document scan',
  custom_branding: 'Custom branding',
  priority_support: 'Priority support',
  whatsapp_integration: 'WhatsApp Cloud API',
  whatsapp_marketing: 'WhatsApp marketing',
  gst_export: 'GST export',
  advanced_analytics: 'Advanced analytics',
  loyalty_program: 'Loyalty and offers',
  stock_audit: 'Stock audit',
  item_photos: 'Item photos',
  catalogue_pro: 'Catalogue themes',
  catalogue_premium: 'Custom catalogue domain',
  catalogue_storefront: 'Public storefront',
  customer_followups: 'Customer follow-ups',
  catalogue_leads: 'Catalogue leads',
  virtual_tryon: 'Virtual try-on',
  buyer_login: 'Buyer login',
  google_reviews: 'Google reviews',
  loan_management: 'Girvi loans',
  multi_branch: 'Multi-branch',
};

export function isPlanLimitKey(value: string): value is PlanLimitKey {
  return (PLAN_LIMIT_KEYS as readonly string[]).includes(value);
}

export function isPlanFeatureKey(value: string): value is PlanFeatureKey {
  return (PLAN_FEATURE_KEYS as readonly string[]).includes(value);
}

export function formatPlanLimit(value: number | null | undefined): string {
  if (value == null) return '—';
  if (value < 0) return 'Unlimited';
  return String(value);
}
