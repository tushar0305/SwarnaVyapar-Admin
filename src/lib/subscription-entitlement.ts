const PAST_DUE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

export type EntitlementInput = {
  status?: string | null;
  current_period_end?: string | null;
};

/** Matches shop-app access: active until period end, past_due for 7 extra days. */
export function isEntitledSubscription(row: EntitlementInput, now = Date.now()): boolean {
  if (!row.status) return false;
  const end = row.current_period_end ? new Date(row.current_period_end).getTime() : NaN;
  if (!Number.isFinite(end)) return false;
  if (row.status === 'active') return end > now;
  if (row.status === 'past_due') return end + PAST_DUE_GRACE_MS > now;
  return false;
}

export function periodEnded(row: EntitlementInput, now = Date.now()): boolean {
  if (!row.current_period_end) return false;
  const end = new Date(row.current_period_end).getTime();
  return Number.isFinite(end) && end <= now;
}

export function daysUntil(iso: string | null | undefined, now = Date.now()): number | null {
  if (!iso) return null;
  const end = new Date(iso).getTime();
  if (!Number.isFinite(end)) return null;
  return Math.ceil((end - now) / 86400000);
}
