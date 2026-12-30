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
import { loadClampedPage, parsePage, paginationHref } from '@/lib/pagination';
import {
  PLAN_LIMIT_KEYS,
  PLAN_LIMIT_LABELS,
  formatPlanLimit,
  isPlanLimitKey,
} from '@/lib/plan-catalog';

interface LimitsPageProps {
  searchParams: Promise<{
    shopId?: string;
    active?: string;
    page?: string;
  }>;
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

async function LivePlanLimits() {
  const plans = await getLivePlans().catch(() => []);
  if (plans.length === 0) {
    return <p className="text-sm text-ink-500">Could not load live plan limits.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="border-b">
            <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-500">
              Limit
            </th>
            {plans.map((plan) => (
              <th
                key={plan.id}
                className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-500"
              >
                {plan.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-50">
          {PLAN_LIMIT_KEYS.map((key) => (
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
    });
    return { rows: result.data ?? [], total: result.count ?? 0 };
  });
  const overrides = loaded.rows;
  const count = loaded.total;
  const page = loaded.page;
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
              <th className="whitespace-nowrap px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-500">
                Shop
              </th>
              <th className="whitespace-nowrap px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-500">
                Limit
              </th>
              <th className="whitespace-nowrap px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-500">
                Value
              </th>
              <th className="whitespace-nowrap px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-500">
                Status
              </th>
              <th className="whitespace-nowrap px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-500">
                Expires
              </th>
              <th className="whitespace-nowrap px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-500">
                Reason
              </th>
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
            { shopId: searchParams.shopId, active: searchParams.active },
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
          <LivePlanLimits />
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
