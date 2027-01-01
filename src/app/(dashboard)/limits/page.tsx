import { Suspense } from 'react';
import Link from 'next/link';
import {
  getAllLimitOverrides,
  getLimitStatistics,
  getShopLimitContext,
} from '@/services/limit-management.service';
import { getLivePlans } from '@/services/plan-entitlements.service';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatDateTime } from '@/lib/utils';
import { LimitActions } from './_components/limit-actions';
import { ShopLimitEditor } from './_components/shop-limit-editor';
import { PageHeader } from '../_components/page-header';
import { PaginationBar } from '../_components/pagination-bar';
import { SortHeader } from '../_components/sort-header';
import { loadClampedPage, parsePage, paginationHref } from '@/lib/pagination';
import { parseDir, parseSortKey, sortHref, sortRows } from '@/lib/table-sort';
import {
  PLAN_LIMIT_KEYS,
  PLAN_LIMIT_LABELS,
  formatPlanLimit,
  isPlanLimitKey,
} from '@/lib/plan-catalog';

const OVERRIDE_SORT_KEYS = ['shop', 'limit', 'value', 'status', 'expires', 'reason'] as const;
const OVERRIDE_SORT_DIR: Record<(typeof OVERRIDE_SORT_KEYS)[number], 'asc' | 'desc'> = {
  shop: 'asc',
  limit: 'asc',
  value: 'desc',
  status: 'desc',
  expires: 'asc',
  reason: 'asc',
};

interface LimitsPageProps {
  searchParams: Promise<{
    shopId?: string;
    active?: string;
    page?: string;
    sort?: string;
    dir?: string;
    planSort?: string;
    planDir?: string;
  }>;
}

function limitSortValue(value: number | null | undefined) {
  if (value == null) return null;
  if (value < 0) return Number.POSITIVE_INFINITY;
  return value;
}

type LimitsFilters = Awaited<LimitsPageProps['searchParams']>;

function shopNameOf(shop: unknown): string {
  if (!shop) return 'Unknown shop';
  const row = Array.isArray(shop) ? shop[0] : shop;
  if (row && typeof row === 'object' && 'shop_name' in row) {
    return String((row as { shop_name?: string }).shop_name || 'Unknown shop');
  }
  return 'Unknown shop';
}

async function LimitStats() {
  const stats = await getLimitStatistics();

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-ink-600">Overrides</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="tnum text-xl font-semibold">{stats.total}</div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-ink-600">Active</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="tnum text-xl font-semibold text-emerald-600">{stats.active}</div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-ink-600">Expired</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="tnum text-xl font-semibold text-ink-600">{stats.expired}</div>
        </CardContent>
      </Card>
    </div>
  );
}

async function LivePlanLimits({
  planSort,
  planDir,
  query,
}: {
  planSort?: string;
  planDir?: string;
  query: Record<string, string | undefined>;
}) {
  const plans = await getLivePlans().catch(() => []);
  if (plans.length === 0) {
    return <p className="text-sm text-ink-500">Could not load live plan limits.</p>;
  }

  const sortKeys = ['limit', ...plans.map((plan) => plan.id)];
  const sort = parseSortKey(planSort, sortKeys, 'limit');
  const dir = parseDir(planDir, sort === 'limit' ? 'asc' : 'desc');
  const keys = planSort
    ? sortRows(
        [...PLAN_LIMIT_KEYS],
        (key) => {
          if (sort === 'limit') return PLAN_LIMIT_LABELS[key];
          const plan = plans.find((row) => row.id === sort);
          return plan ? limitSortValue(plan.limits[key]) : PLAN_LIMIT_LABELS[key];
        },
        dir
      )
    : [...PLAN_LIMIT_KEYS];

  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="border-b">
            <SortHeader
              label="Limit"
              href={sortHref('/limits', query, 'limit', planSort, dir, 'asc', {
                sort: 'planSort',
                dir: 'planDir',
                page: 'page',
              })}
              active={Boolean(planSort) && sort === 'limit'}
              dir={dir}
            />
            {plans.map((plan) => (
              <SortHeader
                key={plan.id}
                label={plan.name}
                href={sortHref('/limits', query, plan.id, planSort, dir, 'desc', {
                  sort: 'planSort',
                  dir: 'planDir',
                  page: 'page',
                })}
                active={Boolean(planSort) && sort === plan.id}
                dir={dir}
              />
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-50">
          {keys.map((key) => (
            <tr key={key}>
              <td className="px-3 py-2 text-sm text-ink-900">{PLAN_LIMIT_LABELS[key]}</td>
              {plans.map((plan) => (
                <td key={plan.id} className="tnum px-3 py-2 text-sm text-ink-700">
                  {formatPlanLimit(plan.limits[key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function ShopEditor({ shopId }: { shopId?: string }) {
  const context = shopId ? await getShopLimitContext(shopId).catch(() => null) : null;
  return (
    <ShopLimitEditor
      initialShopId={context?.shopId}
      initialShopName={context?.shopName}
      initialContext={context}
    />
  );
}

async function LimitsTable({ searchParams }: { searchParams: LimitsFilters }) {
  const requestedPage = parsePage(searchParams.page);
  const requestedSort = searchParams.sort;
  const sort = parseSortKey(requestedSort, OVERRIDE_SORT_KEYS, 'shop');
  const dir = parseDir(searchParams.dir, requestedSort ? OVERRIDE_SORT_DIR[sort] : 'desc');
  const limit = 50;
  const loaded = await loadClampedPage(requestedPage, limit, async (offset, pageSize) => {
    const result = await getAllLimitOverrides({
      shopId: searchParams.shopId,
      active:
        searchParams.active === 'true'
          ? true
          : searchParams.active === 'false'
            ? false
            : undefined,
      limit: pageSize,
      offset,
      sort: requestedSort ? sort : undefined,
      dir: requestedSort ? dir : 'desc',
    });
    return { rows: result.data ?? [], total: result.count ?? 0 };
  });
  const overrides = loaded.rows;
  const count = loaded.total;
  const page = loaded.page;
  const query = {
    shopId: searchParams.shopId,
    active: searchParams.active,
    sort: requestedSort ? sort : undefined,
    dir: requestedSort ? dir : undefined,
    planSort: searchParams.planSort,
    planDir: searchParams.planDir,
  };
  const isActive = (expiresAt: string | null) => {
    if (!expiresAt) return true;
    return new Date(expiresAt) > new Date();
  };

  if (!overrides || overrides.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-ink-500">
        {searchParams.shopId
          ? 'This shop is still on its plan limits.'
          : 'No custom shop limits yet. Pick a shop above to change one.'}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b">
              <SortHeader
                label="Shop"
                href={sortHref('/limits', query, 'shop', requestedSort, dir, OVERRIDE_SORT_DIR.shop)}
                active={Boolean(requestedSort) && sort === 'shop'}
                dir={dir}
              />
              <SortHeader
                label="Limit"
                href={sortHref('/limits', query, 'limit', requestedSort, dir, OVERRIDE_SORT_DIR.limit)}
                active={Boolean(requestedSort) && sort === 'limit'}
                dir={dir}
              />
              <SortHeader
                label="Value"
                href={sortHref('/limits', query, 'value', requestedSort, dir, OVERRIDE_SORT_DIR.value)}
                active={Boolean(requestedSort) && sort === 'value'}
                dir={dir}
              />
              <SortHeader
                label="Status"
                href={sortHref('/limits', query, 'status', requestedSort, dir, OVERRIDE_SORT_DIR.status)}
                active={Boolean(requestedSort) && sort === 'status'}
                dir={dir}
              />
              <SortHeader
                label="Expires"
                href={sortHref('/limits', query, 'expires', requestedSort, dir, OVERRIDE_SORT_DIR.expires)}
                active={Boolean(requestedSort) && sort === 'expires'}
                dir={dir}
              />
              <SortHeader
                label="Reason"
                href={sortHref('/limits', query, 'reason', requestedSort, dir, OVERRIDE_SORT_DIR.reason)}
                active={Boolean(requestedSort) && sort === 'reason'}
                dir={dir}
              />
              <th className="whitespace-nowrap px-3 py-2 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-500">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-50">
            {overrides.map((override) => {
              const limitKey = String(override.limit_key || '');
              const label = isPlanLimitKey(limitKey) ? PLAN_LIMIT_LABELS[limitKey] : limitKey;
              const name = shopNameOf(override.shop);
              return (
                <tr key={override.id} className="hover:bg-ink-50">
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <Link
                      href={`/shops/${override.shop_id}`}
                      className="text-sm font-medium text-ink-900 hover:underline"
                    >
                      {name}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-sm text-ink-900">{label}</td>
                  <td className="tnum px-3 py-2.5 whitespace-nowrap text-sm text-ink-900">
                    {formatPlanLimit(override.override_value)}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <Badge variant={isActive(override.expires_at) ? 'success' : 'secondary'}>
                      {isActive(override.expires_at) ? 'Active' : 'Expired'}
                    </Badge>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-sm text-ink-500">
                    {override.expires_at ? formatDateTime(override.expires_at) : 'Until reset'}
                  </td>
                  <td className="max-w-md px-3 py-2.5 text-sm text-ink-600">
                    <p className="truncate">{override.reason}</p>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-sm">
                    <LimitActions
                      overrideId={override.id}
                      shopId={override.shop_id}
                      shopName={name}
                      limitLabel={label}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <PaginationBar
        page={page}
        pageSize={limit}
        total={count}
        noun="overrides"
        hrefForPage={(nextPage) =>
          paginationHref(
            '/limits',
            query,
            nextPage
          )
        }
      />
    </div>
  );
}

export default async function LimitsPage({ searchParams }: LimitsPageProps) {
  const params = await searchParams;
  const shopId = params.shopId?.trim() || undefined;
  const planQuery = {
    shopId,
    active: params.active,
    page: params.page,
    sort: params.sort,
    dir: params.dir,
    planSort: params.planSort,
    planDir: params.planDir,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Product"
        title="Plan limits"
        subtitle="Live limits come from the current SwarnaVyapar plans. Pick a shop, change only the limits that should differ, then save. Reset puts that shop back on its plan."
      />

      <Card>
        <CardHeader>
          <CardTitle>Live plan limits</CardTitle>
        </CardHeader>
        <CardContent>
          <LivePlanLimits planSort={params.planSort} planDir={params.planDir} query={planQuery} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Set limits for a shop</CardTitle>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<p className="text-sm text-ink-500">Loading shop limits…</p>}>
            <ShopEditor shopId={shopId} />
          </Suspense>
        </CardContent>
      </Card>

      <LimitStats />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle>Current shop overrides</CardTitle>
          <form method="get" action="/limits" className="flex items-center gap-2">
            {shopId ? <input type="hidden" name="shopId" value={shopId} /> : null}
            {params.sort ? <input type="hidden" name="sort" value={params.sort} /> : null}
            {params.dir ? <input type="hidden" name="dir" value={params.dir} /> : null}
            {params.planSort ? <input type="hidden" name="planSort" value={params.planSort} /> : null}
            {params.planDir ? <input type="hidden" name="planDir" value={params.planDir} /> : null}
            <select
              name="active"
              defaultValue={params.active || ''}
              className="h-9 rounded-md border border-ink-300 bg-white px-3 text-sm"
            >
              <option value="">All status</option>
              <option value="true">Active</option>
              <option value="false">Expired</option>
            </select>
            <button
              type="submit"
              className="h-9 rounded-md bg-ink-900 px-3 text-sm font-medium text-white"
            >
              Filter
            </button>
            {params.active || shopId ? (
              <Link href="/limits" className="text-sm text-ink-600 hover:underline">
                Clear
              </Link>
            ) : null}
          </form>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<p className="text-sm text-ink-500">Loading overrides…</p>}>
            <LimitsTable searchParams={{ ...params, shopId }} />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  );
}
