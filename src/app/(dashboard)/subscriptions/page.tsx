import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import {
  getAllSubscriptions,
  getSubscriptionStatistics,
} from '@/services/subscription-management.service';
import { planDisplayName, planMonthlyPrice } from '@/lib/plan-prices';
import {
  daysUntil,
  isEntitledSubscription,
  periodEnded,
} from '@/lib/subscription-entitlement';
import { formatCurrency, formatDate, formatNumber } from '@/lib/utils';
import { EmptyState } from '../_components/empty-state';
import { Metric } from '../_components/metric';
import { PageFrame } from '../_components/page-frame';
import { PageHeader } from '../_components/page-header';
import { SectionPanel } from '../_components/section-panel';
import { SubscriptionActions } from './_components/subscription-actions';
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

const SUB_SORT_KEYS = ['shop', 'plan', 'access', 'period', 'billing'] as const;
const SUB_SORT_DIR: Record<(typeof SUB_SORT_KEYS)[number], 'asc' | 'desc'> = {
  shop: 'asc',
  plan: 'asc',
  access: 'asc',
  period: 'asc',
  billing: 'asc',
};

export const dynamic = 'force-dynamic';

const QUEUE_CHIPS = ['entitled', 'ending', 'canceled', 'past_due', 'all'] as const;
type SubscriptionQueue = (typeof QUEUE_CHIPS)[number];

const QUEUE_LABEL: Record<SubscriptionQueue, string> = {
  entitled: 'Paid access',
  ending: 'Ending soon',
  canceled: 'Canceled shops',
  past_due: 'Past due',
  all: 'All rows',
};

const PLAN_CHIPS = ['free', 'pro', 'business', 'enterprise'] as const;

type SubscriptionRow = Awaited<ReturnType<typeof getAllSubscriptions>>[number];

function readParam(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  const trimmed = raw?.trim();
  return trimmed || undefined;
}

function isQueue(value: string | undefined): value is SubscriptionQueue {
  return Boolean(value && (QUEUE_CHIPS as readonly string[]).includes(value));
}

function isPlanId(value: string | undefined): value is (typeof PLAN_CHIPS)[number] {
  return Boolean(value && (PLAN_CHIPS as readonly string[]).includes(value));
}

function subscriptionsHref(filters: {
  status?: string;
  plan?: string;
  q?: string;
  page?: number;
  sort?: string;
  dir?: string;
}) {
  return paginationHref(
    '/subscriptions',
    {
      status: filters.status && filters.status !== 'entitled' ? filters.status : undefined,
      plan: filters.plan,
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

function statusVariant(status: string, entitled: boolean) {
  if (entitled) return 'success' as const;
  if (status === 'past_due' || status === 'unpaid') return 'warning' as const;
  if (status === 'canceled' || status === 'cancelled') return 'destructive' as const;
  return 'secondary' as const;
}

function accessLabel(row: SubscriptionRow, entitled: boolean) {
  if (entitled && row.status === 'past_due') return 'Past due, still entitled';
  if (entitled) return 'Paid access';
  if (row.status === 'active' && periodEnded(row)) return 'Period ended';
  if (row.status === 'active' && !row.current_period_end) return 'No period end';
  if (row.status === 'canceled') return 'Canceled';
  if (row.status === 'past_due') return 'Past due';
  if (row.status === 'unpaid') return 'Unpaid';
  if (row.status === 'trialing') return 'Trialing';
  return row.status || 'Unknown';
}

function matchesQuery(row: SubscriptionRow, q?: string) {
  if (!q) return true;
  const needle = q.toLowerCase();
  const name = row.shop?.shop_name?.toLowerCase() || '';
  const email = row.shop?.email?.toLowerCase() || '';
  return name.includes(needle) || email.includes(needle);
}

function latestRowPerShop(rows: SubscriptionRow[]) {
  const seen = new Set<string>();
  const latest: SubscriptionRow[] = [];
  for (const row of rows) {
    const key = row.shop_id || row.id;
    if (seen.has(key)) continue;
    seen.add(key);
    latest.push(row);
  }
  return latest;
}

export default async function SubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const requestedQueue = readParam(params.status);
  const queue: SubscriptionQueue = isQueue(requestedQueue) ? requestedQueue : 'entitled';
  const planParam = readParam(params.plan);
  const plan = isPlanId(planParam) ? planParam : undefined;
  const q = readParam(params.q);
  const requestedPage = parsePage(params.page);
  const requestedSort = readParam(params.sort);
  const sort = parseSortKey(requestedSort, SUB_SORT_KEYS, 'shop');
  const dir = parseDir(params.dir, requestedSort ? SUB_SORT_DIR[sort] : 'asc');

  let subscriptions: SubscriptionRow[] = [];
  let stats = {
    total: 0,
    shopsWithRows: 0,
    shopsWithoutRows: 0,
    active: 0,
    entitledShops: 0,
    cancelled: 0,
    canceledShops: 0,
    expired: 0,
    trialing: 0,
    endingSoon: 0,
    mrr: 0,
    byPlanType: {} as Record<string, number>,
  };
  let loadError = false;

  try {
    [subscriptions, stats] = await Promise.all([
      getAllSubscriptions(),
      getSubscriptionStatistics(),
    ]);
  } catch (error) {
    console.error('Subscriptions page load failed:', error);
    loadError = true;
  }

  const entitledShopIds = new Set(
    subscriptions.filter((row) => isEntitledSubscription(row)).map((row) => row.shop_id)
  );

  let visible = subscriptions.filter((row) => matchesQuery(row, q));
  if (plan) visible = visible.filter((row) => row.plan_id === plan);

  if (queue === 'entitled') {
    visible = visible.filter((row) => isEntitledSubscription(row));
  } else if (queue === 'ending') {
    visible = visible.filter((row) => {
      if (!isEntitledSubscription(row)) return false;
      const days = daysUntil(row.current_period_end);
      return days != null && days >= 0 && days <= 30;
    });
  } else if (queue === 'canceled') {
    visible = latestRowPerShop(visible).filter(
      (row) => row.status === 'canceled' && row.shop_id && !entitledShopIds.has(row.shop_id)
    );
  } else if (queue === 'past_due') {
    visible = visible.filter((row) => row.status === 'past_due' || row.status === 'unpaid');
  }

  const filtered = Boolean(q || plan || queue !== 'entitled');
  const sorted = requestedSort
    ? sortRows(
        visible,
        (row) => {
          if (sort === 'plan') return planDisplayName(row.plan_id);
          if (sort === 'access') return accessLabel(row, isEntitledSubscription(row));
          if (sort === 'period') return row.current_period_end;
          if (sort === 'billing') return row.razorpay_subscription_id ? 'Razorpay' : 'Local only';
          return row.shop?.shop_name || '';
        },
        dir
      )
    : visible;
  const page = clampPage(requestedPage, sorted.length, TABLE_PAGE_SIZE);
  const pageRows = slicePage(sorted, page, TABLE_PAGE_SIZE);
  const hrefState = { status: queue, plan, q, sort: requestedSort ? sort : undefined, dir: requestedSort ? dir : undefined };
  const query = {
    status: queue !== 'entitled' ? queue : undefined,
    plan,
    q,
    sort: requestedSort ? sort : undefined,
    dir: requestedSort ? dir : undefined,
  };

  return (
    <PageFrame>
      <PageHeader
        eyebrow="Money"
        title="Subscriptions"
        subtitle="Paid access follows the shop app: active until period end, past due for 7 extra days. Admin cancel and reactivate update this database only, not Razorpay."
        actions={
          <>
            <Link
              href="/billing"
              className="inline-flex h-9 items-center rounded-md border border-ink-200 bg-white px-3 text-sm text-ink-700 hover:border-gold-400"
            >
              Billing events
            </Link>
            <Link
              href="/features"
              className="inline-flex h-9 items-center rounded-md border border-ink-200 bg-white px-3 text-sm text-ink-700 hover:border-gold-400"
            >
              Features
            </Link>
            <Link
              href="/limits"
              className="inline-flex h-9 items-center rounded-md border border-ink-200 bg-white px-3 text-sm text-ink-700 hover:border-gold-400"
            >
              Limits
            </Link>
          </>
        }
      />

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Metric
          label="Paid shops"
          value={formatNumber(stats.entitledShops)}
          scope={`${formatCurrency(stats.mrr)} MRR · ${formatNumber(stats.active)} entitled rows`}
          href={subscriptionsHref({ status: 'entitled' })}
        />
        <Metric
          label="Ending in 30 days"
          value={formatNumber(stats.endingSoon)}
          scope="Still entitled, period ending soon"
          href={subscriptionsHref({ status: 'ending' })}
          tone={stats.endingSoon > 0 ? 'attention' : 'default'}
        />
        <Metric
          label="Canceled shops"
          value={formatNumber(stats.canceledShops)}
          scope={`${formatNumber(stats.cancelled)} canceled rows · ${formatNumber(stats.expired)} past due`}
          href={subscriptionsHref({ status: 'canceled' })}
        />
        <Metric
          label="No plan row"
          value={formatNumber(stats.shopsWithoutRows)}
          scope={`${formatNumber(stats.shopsWithRows)} shops have a subscription row`}
          href="/shops"
        />
      </section>

      {Object.keys(stats.byPlanType).length > 0 ? (
        <SectionPanel
          title="Paid plan mix"
          description="Counts shops with current paid access. Canceled history is excluded."
        >
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {Object.entries(stats.byPlanType).map(([planId, count]) => (
              <Link
                key={planId}
                href={subscriptionsHref({ status: 'entitled', plan: planId, q, sort: requestedSort ? sort : undefined, dir: requestedSort ? dir : undefined })}
                className="rounded-lg bg-ink-50 p-4 hover:bg-gold-50"
              >
                <p className="tnum text-xl font-semibold text-gold-700">{count}</p>
                <p className="text-sm text-ink-700">{planDisplayName(planId)}</p>
                <p className="text-xs text-ink-500">
                  {formatCurrency(planMonthlyPrice(planId))}/mo list price
                </p>
              </Link>
            ))}
          </div>
        </SectionPanel>
      ) : null}

      <SectionPanel
        title="Subscription queue"
        description={`${QUEUE_LABEL[queue]} · ${formatNumber(sorted.length)} matching`}
        action={
          filtered ? (
            <Link href="/subscriptions" className="text-xs font-medium text-gold-700 hover:underline">
              Clear filters
            </Link>
          ) : null
        }
      >
        <div className="space-y-4">
          <form action="/subscriptions" className="flex w-full flex-wrap gap-2">
            {queue !== 'entitled' ? <input type="hidden" name="status" value={queue} /> : null}
            {plan ? <input type="hidden" name="plan" value={plan} /> : null}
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
            {QUEUE_CHIPS.map((item) => (
              <Link
                key={item}
                href={subscriptionsHref({ status: item, plan, q, sort: requestedSort ? sort : undefined, dir: requestedSort ? dir : undefined })}
                className={chipClass(queue === item)}
              >
                {QUEUE_LABEL[item]}
              </Link>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href={subscriptionsHref({ status: queue, q, sort: requestedSort ? sort : undefined, dir: requestedSort ? dir : undefined })}
              className={chipClass(!plan)}
            >
              Any plan
            </Link>
            {PLAN_CHIPS.map((item) => (
              <Link
                key={item}
                href={subscriptionsHref({ status: queue, plan: item, q, sort: requestedSort ? sort : undefined, dir: requestedSort ? dir : undefined })}
                className={chipClass(plan === item)}
              >
                {planDisplayName(item)}
              </Link>
            ))}
          </div>

          {loadError ? (
            <EmptyState
              title="Could not load subscriptions"
              description="Refresh the page. If this keeps happening, check admin access to the subscriptions table."
            />
          ) : sorted.length === 0 ? (
            <EmptyState
              title={
                queue === 'entitled'
                  ? 'No shops currently have paid access'
                  : 'No subscriptions match these filters'
              }
              description={
                queue === 'entitled'
                  ? 'Paid access needs an active or past-due row with a future period end.'
                  : 'Try another status or plan, or clear filters to return to paid shops.'
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-ink-50">
                  <tr>
                    <SortHeader
                      label="Shop"
                      href={sortHref('/subscriptions', query, 'shop', requestedSort ? sort : undefined, dir, SUB_SORT_DIR.shop)}
                      active={Boolean(requestedSort) && sort === 'shop'}
                      dir={dir}
                      className="px-4 py-3"
                    />
                    <SortHeader
                      label="Plan"
                      href={sortHref('/subscriptions', query, 'plan', requestedSort ? sort : undefined, dir, SUB_SORT_DIR.plan)}
                      active={Boolean(requestedSort) && sort === 'plan'}
                      dir={dir}
                      className="px-4 py-3"
                    />
                    <SortHeader
                      label="Access"
                      href={sortHref('/subscriptions', query, 'access', requestedSort ? sort : undefined, dir, SUB_SORT_DIR.access)}
                      active={Boolean(requestedSort) && sort === 'access'}
                      dir={dir}
                      className="px-4 py-3"
                    />
                    <SortHeader
                      label="Period"
                      href={sortHref('/subscriptions', query, 'period', requestedSort ? sort : undefined, dir, SUB_SORT_DIR.period)}
                      active={Boolean(requestedSort) && sort === 'period'}
                      dir={dir}
                      className="px-4 py-3"
                    />
                    <SortHeader
                      label="Billing"
                      href={sortHref('/subscriptions', query, 'billing', requestedSort ? sort : undefined, dir, SUB_SORT_DIR.billing)}
                      active={Boolean(requestedSort) && sort === 'billing'}
                      dir={dir}
                      className="px-4 py-3"
                    />
                    <th className="px-4 py-3 text-right text-xs font-medium uppercase text-ink-500">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-50">
                  {pageRows.map((subscription) => {
                    const entitled = isEntitledSubscription(subscription);
                    const days = daysUntil(subscription.current_period_end);
                    const shopId = subscription.shop?.id || subscription.shop_id;
                    return (
                      <tr key={subscription.id} className="hover:bg-ink-50">
                        <td className="px-4 py-3">
                          {shopId ? (
                            <Link
                              href={`/shops/${shopId}`}
                              className="text-sm font-medium text-ink-900 hover:text-gold-700"
                            >
                              {subscription.shop?.shop_name || 'Unknown shop'}
                            </Link>
                          ) : (
                            <p className="text-sm font-medium text-ink-900">
                              {subscription.shop?.shop_name || 'Unknown shop'}
                            </p>
                          )}
                          <p className="text-xs text-ink-500">
                            {subscription.shop?.email || 'No shop email'}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-sm font-medium text-ink-800">
                            {planDisplayName(subscription.plan_id)}
                          </p>
                          <p className="text-xs text-ink-500">
                            {formatCurrency(planMonthlyPrice(subscription.plan_id))}/mo
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={statusVariant(subscription.status, entitled)}>
                            {accessLabel(subscription, entitled)}
                          </Badge>
                          {subscription.cancel_at_period_end &&
                          subscription.status !== 'canceled' ? (
                            <p className="mt-1 text-xs text-ink-500">Cancels at period end</p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-sm text-ink-600">
                          <p>
                            {subscription.current_period_end
                              ? formatDate(subscription.current_period_end)
                              : 'No end date'}
                          </p>
                          <p className="text-xs text-ink-500">
                            {days == null
                              ? 'Period end missing'
                              : days < 0
                                ? `${Math.abs(days)}d ago`
                                : days === 0
                                  ? 'Ends today'
                                  : `${days}d left`}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-sm text-ink-600">
                          {subscription.razorpay_subscription_id ? 'Razorpay' : 'Local only'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <SubscriptionActions
                            id={subscription.id}
                            status={subscription.status}
                            shopId={shopId}
                            periodEnded={periodEnded(subscription)}
                          />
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
              noun="subscriptions"
              hrefForPage={(nextPage) =>
                subscriptionsHref({ ...hrefState, page: nextPage })
              }
            />
          ) : null}
        </div>
      </SectionPanel>
    </PageFrame>
  );
}
