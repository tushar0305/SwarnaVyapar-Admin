/** Live plan keys used by the product app. Keep in sync with SwarnaVyapar plan-catalog / plan-normalize. */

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
  inventory: 'Live stock',
  khatabook: 'Khata accounts',
  schemes: 'Gold schemes',
  scheme_enrollments: 'Scheme enrollments',
  loans: 'Active girvi',
  branches: 'Shops',
  ai_queries: 'SwarnaAI questions / month',
  scan_queries: 'AI bill & stock scans / month',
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
  ai_insights: 'SwarnaAI chat',
  document_scan: 'AI bill & stock scan',
  custom_branding: 'Shop logo & bill templates',
  priority_support: 'Priority support',
  whatsapp_integration: 'WhatsApp bills & reminders',
  whatsapp_marketing: 'WhatsApp campaigns',
  gst_export: 'GST report & CA pack',
  advanced_analytics: 'Profit & margin report',
  loyalty_program: 'Loyalty, vouchers & referrals',
  stock_audit: 'Stock count by scanning',
  item_photos: 'Item photos',
  catalogue_pro: 'Categories, collections & Theme Studio',
  catalogue_premium: 'Custom domain',
  catalogue_storefront: 'Public storefront',
  customer_followups: 'Customer follow-ups',
  catalogue_leads: 'Catalogue leads',
  virtual_tryon: 'Virtual try-on',
  buyer_login: 'Buyer login',
  google_reviews: 'Google review page',
  loan_management: 'Girvi / loans',
  multi_branch: 'Owner HQ across shops',
};

export const PLAN_FEATURE_DESCRIPTIONS: Record<PlanFeatureKey, string> = {
  ai_insights: 'Shop Q&A grounded in live shop data.',
  document_scan: 'Photograph a supplier bill to draft stock or an invoice.',
  custom_branding: 'Shop logo on bills, and layouts beyond Classic.',
  priority_support: 'Faster help when something breaks.',
  whatsapp_integration: 'Bills and reminders sent from the shop’s own WhatsApp number.',
  whatsapp_marketing: 'Festival and win-back campaigns from the shop’s own number.',
  gst_export: 'GST summary and files for the CA.',
  advanced_analytics: 'Profit and margin, stock ageing, and slow movers.',
  loyalty_program: 'Points, vouchers, and referrals at checkout.',
  stock_audit: 'Scan-based stock count with approval and export.',
  item_photos: 'Photos on inventory items and beside invoice lines.',
  catalogue_pro: 'Catalogue categories, collections, and Theme Studio.',
  catalogue_premium: 'Catalogue on the shop’s own web address.',
  catalogue_storefront: 'Public shop website with WhatsApp enquire.',
  customer_followups: 'Reminders to call back a customer about a piece they liked.',
  catalogue_leads: 'Lead inbox, appointments, wishlist, and reserve requests.',
  virtual_tryon: 'Buyers try pieces on their phone or the counter mirror.',
  buyer_login: 'Customers sign in to see bills, schemes, and points.',
  google_reviews: 'Included on Business. ₹499 once per shop on other plans.',
  loan_management: 'Pledge tracking with collateral, within the plan limit.',
  multi_branch: 'More than one shop workspace under the same owner.',
};

const ZERO_LIMITS: Record<PlanLimitKey, number> = {
  invoices: 0,
  customers: 0,
  staff: 0,
  inventory: 0,
  khatabook: 0,
  schemes: 0,
  scheme_enrollments: 0,
  loans: 0,
  branches: 1,
  ai_queries: 0,
  scan_queries: 0,
  catalogue_products: 0,
};

const DEFAULT_FEATURES: Record<PlanFeatureKey, boolean> = {
  ai_insights: false,
  document_scan: false,
  custom_branding: false,
  priority_support: false,
  whatsapp_integration: false,
  whatsapp_marketing: false,
  gst_export: false,
  advanced_analytics: false,
  loyalty_program: false,
  stock_audit: false,
  item_photos: false,
  catalogue_pro: false,
  catalogue_premium: false,
  catalogue_storefront: false,
  customer_followups: false,
  catalogue_leads: false,
  virtual_tryon: false,
  buyer_login: false,
  google_reviews: false,
  loan_management: false,
  multi_branch: false,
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
  if (value === 0) return '—';
  return value.toLocaleString('en-IN');
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Same fallbacks the shop app uses when a stored plan is missing a newer key. */
export function normalizePlanLimits(raw: unknown): Record<PlanLimitKey, number> {
  if (!raw || typeof raw !== 'object') return { ...ZERO_LIMITS };
  const value = raw as Record<string, unknown>;
  return {
    invoices: numberOr(value.invoices, ZERO_LIMITS.invoices),
    customers: numberOr(value.customers, ZERO_LIMITS.customers),
    staff: numberOr(value.staff, ZERO_LIMITS.staff),
    inventory: numberOr(value.inventory, ZERO_LIMITS.inventory),
    khatabook: numberOr(value.khatabook, ZERO_LIMITS.khatabook),
    schemes: numberOr(value.schemes, ZERO_LIMITS.schemes),
    scheme_enrollments: numberOr(value.scheme_enrollments, ZERO_LIMITS.scheme_enrollments),
    loans: numberOr(value.loans, ZERO_LIMITS.loans),
    branches: numberOr(value.branches, ZERO_LIMITS.branches),
    ai_queries: numberOr(value.ai_queries ?? value.ai_tokens, ZERO_LIMITS.ai_queries),
    scan_queries: numberOr(value.scan_queries, ZERO_LIMITS.scan_queries),
    catalogue_products: numberOr(value.catalogue_products, ZERO_LIMITS.catalogue_products),
  };
}

export function normalizePlanFeatures(raw: unknown): Record<PlanFeatureKey, boolean> {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_FEATURES };
  const value = raw as Record<string, unknown>;
  const legacyReports = Boolean(value.advanced_reports);
  return {
    ai_insights: Boolean(value.ai_insights),
    document_scan: Boolean(value.document_scan),
    custom_branding: Boolean(value.custom_branding),
    priority_support: Boolean(value.priority_support),
    whatsapp_integration: Boolean(value.whatsapp_integration),
    whatsapp_marketing: value.whatsapp_marketing != null ? Boolean(value.whatsapp_marketing) : false,
    gst_export: value.gst_export != null ? Boolean(value.gst_export) : legacyReports,
    advanced_analytics:
      value.advanced_analytics != null ? Boolean(value.advanced_analytics) : legacyReports,
    loyalty_program: Boolean(value.loyalty_program),
    stock_audit:
      value.stock_audit != null ? Boolean(value.stock_audit) : Boolean(value.loyalty_program),
    item_photos:
      value.item_photos != null ? Boolean(value.item_photos) : Boolean(value.custom_branding),
    catalogue_pro: Boolean(value.catalogue_pro),
    catalogue_premium: Boolean(value.catalogue_premium),
    catalogue_storefront:
      value.catalogue_storefront != null
        ? Boolean(value.catalogue_storefront)
        : Boolean(value.catalogue_premium),
    customer_followups: value.customer_followups != null ? Boolean(value.customer_followups) : true,
    catalogue_leads: value.catalogue_leads != null ? Boolean(value.catalogue_leads) : true,
    virtual_tryon: value.virtual_tryon != null ? Boolean(value.virtual_tryon) : true,
    buyer_login: value.buyer_login != null ? Boolean(value.buyer_login) : true,
    google_reviews: Boolean(value.google_reviews),
    loan_management: Boolean(value.loan_management),
    multi_branch: Boolean(value.multi_branch),
  };
}
