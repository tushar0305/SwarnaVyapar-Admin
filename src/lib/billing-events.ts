export type BillingKind =
  | 'payment'
  | 'failed'
  | 'abandoned'
  | 'canceled'
  | 'checkout'
  | 'lifecycle';

export const BILLING_KIND_LABEL: Record<BillingKind, string> = {
  payment: 'Charged',
  failed: 'Failed',
  abandoned: 'Abandoned',
  canceled: 'Canceled',
  checkout: 'Checkout',
  lifecycle: 'Lifecycle',
};

const EVENT_LABEL: Record<string, string> = {
  checkout_started: 'Checkout started',
  checkout_abandoned: 'Checkout abandoned',
  cancelled_immediate: 'Canceled immediately',
  sync_canceled: 'Provider canceled',
  'subscription.charged': 'Subscription charged',
  payment_verified: 'Payment verified',
};

export function classifyBillingEvent(eventType: string): BillingKind {
  if (
    /payment\.(captured|authorized)|invoice\.paid|charged|captured|payment_verified/i.test(
      eventType
    )
  ) {
    return 'payment';
  }
  if (/failed|halted|unpaid|past_due/i.test(eventType)) return 'failed';
  if (/abandoned/i.test(eventType)) return 'abandoned';
  if (/canceled|cancelled/i.test(eventType)) return 'canceled';
  if (/checkout_started|checkout\.started/i.test(eventType)) return 'checkout';
  return 'lifecycle';
}

export function billingEventLabel(eventType: string): string {
  return EVENT_LABEL[eventType] || eventType.replace(/[._]/g, ' ');
}

export function isFollowUpKind(kind: BillingKind): boolean {
  return kind === 'abandoned' || kind === 'canceled' || kind === 'failed';
}

export function amountFromPayload(payload: Record<string, unknown> | null): number | null {
  if (!payload) return null;
  const nested = payload.payload as Record<string, unknown> | undefined;
  const payment =
    (payload.payment as Record<string, unknown> | undefined) ||
    (nested?.payment as Record<string, unknown> | undefined);
  const entity =
    (payment?.entity as Record<string, unknown> | undefined) ||
    (nested?.entity as Record<string, unknown> | undefined) ||
    payment;
  const raw = entity?.amount ?? payload.amount ?? nested?.amount;
  if (raw == null || raw === '') return null;
  const amountPaise = Number(raw);
  if (!Number.isFinite(amountPaise) || amountPaise <= 0) return null;
  return amountPaise >= 100 ? amountPaise / 100 : amountPaise;
}

export function planIdFromPayload(payload: Record<string, unknown> | null): string | null {
  if (!payload) return null;
  const raw = payload.planId ?? payload.plan_id ?? payload.planCode;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}
