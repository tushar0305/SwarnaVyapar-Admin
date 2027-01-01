import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import {
  getAllPaymentHistory,
  getBillingStatistics,
} from '@/services/billing.service';
import { getAllSubscriptions } from '@/services/subscription-management.service';
import {
  BILLING_KIND_LABEL,
  amountFromPayload,
  billingEventLabel,
  classifyBillingEvent,
  isFollowUpKind,
  planIdFromPayload,
  type BillingKind,
} from '@/lib/billing-events';
import { planDisplayName, planMonthlyPrice } from '@/lib/plan-prices';
import { isEntitledSubscription } from '@/lib/subscription-entitlement';
import { formatCurrency, formatDateTime, formatNumber } from '@/lib/utils';
import { isUuid } from '@/lib/admin-ids';
import { EmptyState } from '../_components/empty-state';
import { Metric } from '../_components/metric';
import { PageFrame } from '../_components/page-frame';
import { PageHeader } from '../_components/page-header';
import { SectionPanel } from '../_components/section-panel';
import { PaginationBar } from '../_components/pagination-bar';
import {
  TABLE_PAGE_SIZE,
  clampPage,
  parsePage,
  paginationHref,
  slicePage,
} from '@/lib/pagination';
import { SortHeader } from '../_components/sort-header';
import { parseDir, parseSortKey, sortHref, sortRows } from '@/lib/table-sort';

const BILLING_SORT_KEYS = ['shop', 'event', 'plan', 'amount', 'date'] as const;
const BILLING_SORT_DIR: Record<(typeof BILLING_SORT_KEYS)[number], 'asc' | 'desc'> = {
  shop: 'asc',
  event: 'asc',
  plan: 'asc',
  amount: 'desc',
  date: 'desc',
};

export const dynamic = 'force-dynamic';

const KIND_CHIPS: Array<BillingKind | 'all'> = [
  'all',
  'payment',
  'checkout',
  'abandoned',
  'canceled',
  'failed',
  'lifecycle',
];

function readParam(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  const trimmed = raw?.trim();
  return trimmed || undefined;
}

function isKind(value: string | undefined): value is BillingKind {
  return Boolean(value && value in BILLING_KIND_LABEL);
}

function billingHref(filters: {
  kind?: string;
  shopId?: string;
  q?: string;
  page?: number;
  sort?: string;
  dir?: string;
}) {
  return paginationHref(
    '/billing',
    {
      kind: filters.kind && filters.kind !== 'all' ? filters.kind : undefined,
      shopId: filters.shopId,
      q: filters.q,
      sort: filters.sort,
      dir: filters.dir,
    },
    filters.page ?? 1
  );
}

function chipClass(active: boolean) {
  return active
    ? 'inline-flex h-8 items-center rounded-full bg-ink-900 px-3 text-xs font-medium text-white'
    : 'inline-flex h-8 items-center rounded-full border border-ink-200 bg-white px-3 text-xs font-medium text-ink-700 hover:border-gold-400';
}

function kindVariant(kind: BillingKind) {
  if (kind === 'payment') return 'success' as const;
  if (kind === 'checkout' || kind === 'lifecycle') return 'secondary' as const;
  if (kind === 'abandoned') return 'warning' as const;
  return 'destructive' as const;
}

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const requestedKind = readParam(params.kind);
  const kind: BillingKind | 'all' = isKind(requestedKind) ? requestedKind : 'all';
  const shopIdParam = readParam(params.shopId);
  const shopId = shopIdParam && isUuid(shopIdParam) ? shopIdParam : undefined;
  const q = readParam(params.q);
  const requestedPage = parsePage(params.page);
  const requestedSort = readParam(params.sort);
  const sort = parseSortKey(requestedSort, BILLING_SORT_KEYS, 'date');
  const dir = parseDir(params.dir, requestedSort ? BILLING_SORT_DIR[sort] : 'desc');

  let payments: Awaited<ReturnType<typeof getAllPaymentHistory>> = [];
  let subscriptions: Awaited<ReturnType<typeof getAllSubscriptions>> = [];
  let stats = {
    capturedVolume: 0,
    capturedPaymentCount: 0,
    totalRevenue: 0,
    totalRefunds: 0,
    netRevenue: 0,
    activeSubscriptions: 0,
    mrr: 0,
    avgRevenuePerSubscription: 0,
    failedPayments: 0,
    abandonedCheckouts: 0,
    canceledSignals: 0,
    followUpCount: 0,
    followUpEvents: 0,
    checkoutStarted: 0,
    lifecycleEventCount: 0,
    eventCount: 0,
    hasCapturedPayments: false,
    paymentsMissingAmount: 0,
  };
  let loadError = false;

  try {
    [payments, stats, subscriptions] = await Promise.all([
      getAllPaymentHistory({ limit: 500 }),
      getBillingStatistics(),
      getAllSubscriptions(),
    ]);
  } catch (error) {
    console.error('Billing page load failed:', error);
    loadError = true;
  }

  const entitledShopIds = new Set(
    subscriptions
      .filter((row) => isEntitledSubscription(row) && row.shop_id)
      .map((row) => row.shop_id as string)
  );

  const latestByShop = new Map<string, (typeof payments)[number]>();
  for (const event of payments) {
    if (!event.shop_id || latestByShop.has(event.shop_id)) continue;
    latestByShop.set(event.shop_id, event);
  }

  const followUps = [...latestByShop.values()].filter((event) => {
    const eventKind = classifyBillingEvent(event.event_type);
    return isFollowUpKind(eventKind) && event.shop_id && !entitledShopIds.has(event.shop_id);
  });

  const shopName = shopId
    ? payments.find((event) => event.shop_id === shopId)?.shop?.shop_name ||
      subscriptions.find((row) => row.shop_id === shopId)?.shop?.shop_name ||
      'Selected shop'
    : null;

  let visible = payments;
  if (shopId) visible = visible.filter((event) => event.shop_id === shopId);
  if (kind !== 'all') {
    visible = visible.filter((event) => classifyBillingEvent(event.event_type) === kind);
  }
  if (q) {
    const needle = q.toLowerCase();
    visible = visible.filter((event) => {
      const name = event.shop?.shop_name?.toLowerCase() || '';
      const email = event.shop?.email?.toLowerCase() || '';
      return name.includes(needle) || email.includes(needle);
    });
  }

  const filtered = Boolean(shopId || q || kind !== 'all');
  const sorted = requestedSort
    ? sortRows(
        visible,
        (event) => {
          if (sort === 'event') return billingEventLabel(event.event_type);
          if (sort === 'plan') {
            const planId = planIdFromPayload(event.payload);
            return planId ? planDisplayName(planId) : null;
          }
          if (sort === 'amount') return amountFromPayload(event.payload);
          if (sort === 'date') return event.created_at;
          return event.shop?.shop_name || '';
        },
        dir
      )
    : visible;
  const page = clampPage(requestedPage, sorted.length, TABLE_PAGE_SIZE);
  const pageRows = slicePage(sorted, page, TABLE_PAGE_SIZE);
  const query = {
    kind: kind !== 'all' ? kind : undefined,
    shopId,
    q,
    sort: requestedSort ? sort : undefined,
    dir: requestedSort ? dir : undefined,
  };
  const capturedScope = stats.hasCapturedPayments
    ? stats.paymentsMissingAmount > 0
      ? `${formatNumber(stats.capturedPaymentCount)} payment events · ${formatNumber(stats.paymentsMissingAmount)} missing amount`
      : `${formatNumber(stats.capturedPaymentCount)} payment events`
    : 'No charged events in billing_events yet';

  return (
    <PageFrame>
      <PageHeader
        eyebrow="Money"
        title="Billing & Payments"
        subtitle="Webhook amounts are shown only when a payload stores them. Checkout, cancel, and verified events stay as follow-up or history, not revenue."
        actions={
          <>
            <Link
              href="/subscriptions"
              className="inline-flex h-9 items-center rounded-md border border-ink-200 bg-white px-3 text-sm text-ink-700 hover:border-gold-400"
            >
              Subscriptions
            </Link>
            <Link
              href="/shops"
              className="inline-flex h-9 items-center rounded-md border border-ink-200 bg-white px-3 text-sm text-ink-700 hover:border-gold-400"
            >
              Shops
            </Link>
          </>
        }
      />

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Metric
          label="Captured volume"
          value={
            stats.hasCapturedPayments
              ? stats.capturedVolume > 0
                ? formatCurrency(stats.capturedVolume)
                : 'Amount missing'
              : '—'
          }
          scope={capturedScope}
          href={billingHref({ kind: 'payment' })}
        />
        <Metric
          label="MRR"
          value={formatCurrency(stats.mrr)}
          scope={`${formatNumber(stats.activeSubscriptions)} entitled paid plans × list price`}
          href="/subscriptions"
        />
        <Metric
          label="Paid shops"
          value={formatNumber(stats.activeSubscriptions)}
          scope={`Avg ${formatCurrency(Math.round(stats.avgRevenuePerSubscription))} / shop`}
          href="/subscriptions"
        />
        <Metric
          label="Follow-up shops"
          value={formatNumber(stats.followUpCount)}
          scope={`${formatNumber(stats.abandonedCheckouts)} abandoned · ${formatNumber(stats.canceledSignals)} canceled · ${formatNumber(stats.failedPayments)} failed events`}
          tone={stats.followUpCount > 0 ? 'attention' : 'default'}
        />
      </section>

      <SectionPanel
        title="Follow-up queue"
        description="One row per shop whose latest billing event is abandoned, canceled, or failed, and who does not currently have paid access."
      >
        {loadError ? (
          <EmptyState
            title="Could not load billing events"
            description="Refresh the page. If this keeps happening, check admin access to billing_events."
          />
        ) : followUps.length === 0 ? (
          <EmptyState
            title="No shops waiting on billing follow-up"
            description="Abandoned, canceled, and failed events appear here when the shop is not currently entitled."
          />
        ) : (
          <div className="space-y-2">
            {followUps.map((event) => {
              const eventKind = classifyBillingEvent(event.event_type);
              const planId = planIdFromPayload(event.payload);
              return (
                <div
                  key={event.shop_id || event.id}
                  className="flex flex-col gap-3 rounded-lg bg-ink-50 p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-sm font-medium text-ink-900">
                      {event.shop_id ? (
                        <Link href={`/shops/${event.shop_id}`} className="hover:text-gold-700">
                          {event.shop?.shop_name || 'Unknown shop'}
                        </Link>
                      ) : (
                        event.shop?.shop_name || 'Unknown shop'
                      )}
                    </p>
                    <p className="text-xs text-ink-500">
                      {billingEventLabel(event.event_type)}
                      {planId ? ` · ${planDisplayName(planId)}` : ''}
                      {' · '}
                      {formatDateTime(event.created_at)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={kindVariant(eventKind)}>
                      {BILLING_KIND_LABEL[eventKind]}
                    </Badge>
                    {event.shop_id ? (
                      <>
                        <Link
                          href={`/shops/${event.shop_id}`}
                          className="inline-flex h-8 items-center rounded-md border border-ink-200 bg-white px-2.5 text-xs font-medium text-ink-700 hover:border-gold-400"
                        >
                          Change plan
                        </Link>
                        <Link
                          href={`/whatsapp?shopId=${event.shop_id}`}
                          className="inline-flex h-8 items-center rounded-md border border-ink-200 bg-white px-2.5 text-xs font-medium text-ink-700 hover:border-gold-400"
                        >
                          WhatsApp
                        </Link>
                        <Link
                          href={billingHref({ shopId: event.shop_id })}
                          className="inline-flex h-8 items-center rounded-md border border-ink-200 bg-white px-2.5 text-xs font-medium text-ink-700 hover:border-gold-400"
                        >
                          Shop events
                        </Link>
                      </>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SectionPanel>

      <SectionPanel
        title="Recent billing events"
        description={
          shopName
            ? `${formatNumber(sorted.length)} events for ${shopName}`
            : `${formatNumber(sorted.length)} of ${formatNumber(payments.length)} events in the latest window`
        }
        action={
          filtered ? (
            <Link href="/billing" className="text-xs font-medium text-gold-700 hover:underline">
              Clear filters
            </Link>
          ) : null
        }
      >
        <div className="space-y-4">
          <form action="/billing" className="flex w-full flex-wrap gap-2">
            {kind !== 'all' ? <input type="hidden" name="kind" value={kind} /> : null}
            {shopId ? <input type="hidden" name="shopId" value={shopId} /> : null}
            {requestedSort ? <input type="hidden" name="sort" value={sort} /> : null}
            {requestedSort ? <input type="hidden" name="dir" value={dir} /> : null}
            <input
              name="q"
              defaultValue={q ?? ''}
              placeholder="Search shop name or email"
              className="h-9 min-w-[220px] flex-1 rounded-md border border-ink-300 bg-white px-3 text-sm"
            />
            <button
              type="submit"
              className="h-9 rounded-md bg-ink-900 px-4 text-sm font-medium text-white"
            >
              Search
            </button>
          </form>

          <div className="flex flex-wrap gap-2">
            {KIND_CHIPS.map((item) => (
              <Link
                key={item}
                href={billingHref({ kind: item, shopId, q, sort: requestedSort ? sort : undefined, dir: requestedSort ? dir : undefined })}
                className={chipClass(kind === item)}
              >
                {item === 'all' ? 'All events' : BILLING_KIND_LABEL[item]}
              </Link>
            ))}
          </div>

          {loadError ? (
            <EmptyState
              title="Could not load billing events"
              description="Refresh the page to try again."
            />
          ) : sorted.length === 0 ? (
            <EmptyState
              title="No billing events match these filters"
              description="Events appear when Razorpay or the shop app writes billing_events."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-ink-50">
                  <tr>
                    <SortHeader
                      label="Shop"
                      href={sortHref('/billing', query, 'shop', requestedSort ? sort : undefined, dir, BILLING_SORT_DIR.shop)}
                      active={Boolean(requestedSort) && sort === 'shop'}
                      dir={dir}
                      className="px-4 py-3"
                    />
                    <SortHeader
                      label="Event"
                      href={sortHref('/billing', query, 'event', requestedSort ? sort : undefined, dir, BILLING_SORT_DIR.event)}
                      active={Boolean(requestedSort) && sort === 'event'}
                      dir={dir}
                      className="px-4 py-3"
                    />
                    <SortHeader
                      label="Plan"
                      href={sortHref('/billing', query, 'plan', requestedSort ? sort : undefined, dir, BILLING_SORT_DIR.plan)}
                      active={Boolean(requestedSort) && sort === 'plan'}
                      dir={dir}
                      className="px-4 py-3"
                    />
                    <SortHeader
                      label="Amount"
                      href={sortHref('/billing', query, 'amount', requestedSort ? sort : undefined, dir, BILLING_SORT_DIR.amount)}
                      active={Boolean(requestedSort) && sort === 'amount'}
                      dir={dir}
                      className="px-4 py-3"
                    />
                    <SortHeader
                      label="Date"
                      href={sortHref('/billing', query, 'date', requestedSort ? sort : undefined, dir, BILLING_SORT_DIR.date)}
                      active={Boolean(requestedSort) && sort === 'date'}
                      dir={dir}
                      className="px-4 py-3"
                    />
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-50">
                  {pageRows.map((event) => {
                    const eventKind = classifyBillingEvent(event.event_type);
                    const amount = amountFromPayload(event.payload);
                    const planId = planIdFromPayload(event.payload);
                    return (
                      <tr key={event.id} className="hover:bg-ink-50">
                        <td className="px-4 py-3">
                          <p className="text-sm font-medium text-ink-900">
                            {event.shop_id ? (
                              <Link href={`/shops/${event.shop_id}`} className="hover:text-gold-700">
                                {event.shop?.shop_name || 'Unknown shop'}
                              </Link>
                            ) : (
                              event.shop?.shop_name || 'Unknown shop'
                            )}
                          </p>
                          <p className="text-xs text-ink-500">{event.shop?.email || 'No shop email'}</p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant={kindVariant(eventKind)}>
                              {BILLING_KIND_LABEL[eventKind]}
                            </Badge>
                            <span className="text-sm text-ink-700">
                              {billingEventLabel(event.event_type)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-ink-500">{event.source}</p>
                        </td>
                        <td className="px-4 py-3 text-sm text-ink-600">
                          {planId ? (
                            <>
                              <p>{planDisplayName(planId)}</p>
                              <p className="text-xs text-ink-500">
                                {formatCurrency(planMonthlyPrice(planId))}/mo list
                              </p>
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-4 py-3 text-sm text-ink-600">
                          {amount != null ? formatCurrency(amount) : 'No amount stored'}
                          {event.razorpay_payment_id ? (
                            <p className="text-xs text-ink-500">Payment id stored</p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-sm text-ink-600">
                          {formatDateTime(event.created_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {!loadError && sorted.length > 0 ? (
            <PaginationBar
              page={page}
              pageSize={TABLE_PAGE_SIZE}
              total={sorted.length}
              noun="events"
              hrefForPage={(nextPage) =>
                billingHref({
                  kind,
                  shopId,
                  q,
                  page: nextPage,
                  sort: requestedSort ? sort : undefined,
                  dir: requestedSort ? dir : undefined,
                })
              }
            />
          ) : null}
        </div>
      </SectionPanel>
    </PageFrame>
  );
}
