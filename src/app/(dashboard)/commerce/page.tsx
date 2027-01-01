import { Suspense } from 'react';
import Link from 'next/link';
import { getCommandCenter } from '@/services/command-center.service';
import { formatCurrency, formatNumber } from '@/lib/utils';
import {
  TABLE_PAGE_SIZE,
  clampPage,
  parsePage,
  paginationHref,
  slicePage,
} from '@/lib/pagination';
import { Metric } from '../_components/metric';
import { PageHeader } from '../_components/page-header';
import { PageFrame } from '../_components/page-frame';
import { PageSkeleton } from '../_components/page-skeleton';
import { EmptyState } from '../_components/empty-state';
import { PaginationBar } from '../_components/pagination-bar';
import { SortHeader } from '../_components/sort-header';
import { parseDir, parseSortKey, sortHref, sortRows } from '@/lib/table-sort';

export const dynamic = 'force-dynamic';

const COMMERCE_SORT_KEYS = ['shop', 'plan', 'sales', 'collected', 'due', 'invoices'] as const;
const COMMERCE_SORT_DIR: Record<(typeof COMMERCE_SORT_KEYS)[number], 'asc' | 'desc'> = {
  shop: 'asc',
  plan: 'asc',
  sales: 'desc',
  collected: 'desc',
  due: 'desc',
  invoices: 'desc',
};

async function CommerceBody({
  page,
  sort,
  dir,
}: {
  page: number;
  sort: (typeof COMMERCE_SORT_KEYS)[number];
  dir: 'asc' | 'desc';
}) {
  const data = await getCommandCenter();
  const rows = sortRows(
    data.tenants,
    (shop) => {
      if (sort === 'shop') return shop.name;
      if (sort === 'plan') return shop.plan;
      if (sort === 'collected') return shop.collected30d;
      if (sort === 'due') return shop.balanceDue;
      if (sort === 'invoices') return shop.invoices30d;
      return shop.gmv30d;
    },
    dir
  );
  const safePage = clampPage(page, rows.length, TABLE_PAGE_SIZE);
  const pageRows = slicePage(rows, safePage, TABLE_PAGE_SIZE);
  const query = { sort, dir };

  return (
    <div className="flex w-full flex-col gap-6">
      <section className="grid w-full grid-cols-2 gap-3 xl:grid-cols-4">
        <Metric
          label="Invoice value"
          value={formatCurrency(data.commerce.gmv30d)}
          scope={`${formatNumber(data.commerce.invoices30d)} invoices · today ${formatNumber(data.commerce.invoicesToday)}`}
        />
        <Metric
          label="Collected"
          value={formatCurrency(data.commerce.collected30d)}
          scope="Payments in the last 30 days"
        />
        <Metric
          label="Balance due"
          value={formatCurrency(data.commerce.balanceDue)}
          scope="Still unpaid on open invoices"
          tone={data.commerce.balanceDue > 0 ? 'attention' : 'default'}
        />
        <Metric
          label="SwarnaVyapar MRR"
          value={formatCurrency(data.subscriptions.mrrInr)}
          scope="Active plan prices, separate from shop sales"
          href="/billing"
        />
      </section>

      <div className="overflow-hidden rounded-lg border border-ink-100 bg-white">
        <div className="overflow-x-auto">
          {rows.length === 0 ? (
            <EmptyState
              title="No shop sales yet"
              description="Invoice totals will show here once shops bill customers."
            />
          ) : (
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b bg-ink-50 text-left text-xs uppercase tracking-wide text-ink-500">
                <tr>
                  <SortHeader
                    label="Shop"
                    href={sortHref('/commerce', query, 'shop', sort, dir, COMMERCE_SORT_DIR.shop)}
                    active={sort === 'shop'}
                    dir={dir}
                    className="px-4 py-3"
                  />
                  <SortHeader
                    label="Plan"
                    href={sortHref('/commerce', query, 'plan', sort, dir, COMMERCE_SORT_DIR.plan)}
                    active={sort === 'plan'}
                    dir={dir}
                    className="px-4 py-3"
                  />
                  <SortHeader
                    label="Sales 30d"
                    href={sortHref('/commerce', query, 'sales', sort, dir, COMMERCE_SORT_DIR.sales)}
                    active={sort === 'sales'}
                    dir={dir}
                    align="right"
                    className="px-4 py-3"
                  />
                  <SortHeader
                    label="Collected"
                    href={sortHref(
                      '/commerce',
                      query,
                      'collected',
                      sort,
                      dir,
                      COMMERCE_SORT_DIR.collected
                    )}
                    active={sort === 'collected'}
                    dir={dir}
                    align="right"
                    className="px-4 py-3"
                  />
                  <SortHeader
                    label="Due"
                    href={sortHref('/commerce', query, 'due', sort, dir, COMMERCE_SORT_DIR.due)}
                    active={sort === 'due'}
                    dir={dir}
                    align="right"
                    className="px-4 py-3"
                  />
                  <SortHeader
                    label="Invoices"
                    href={sortHref(
                      '/commerce',
                      query,
                      'invoices',
                      sort,
                      dir,
                      COMMERCE_SORT_DIR.invoices
                    )}
                    active={sort === 'invoices'}
                    dir={dir}
                    align="right"
                    className="px-4 py-3"
                  />
                  <th className="px-4 py-3 text-right font-medium">Open</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-50">
                {pageRows.map((shop) => (
                  <tr key={shop.id} className="hover:bg-ink-50/80">
                    <td className="px-4 py-3">
                      <Link
                        href={`/shops/${shop.id}`}
                        className="font-medium text-ink-900 hover:text-gold-700"
                      >
                        {shop.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-ink-600">
                      {shop.plan}
                      <span className="block text-xs text-ink-400">{shop.subscriptionStatus}</span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatCurrency(shop.gmv30d)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatCurrency(shop.collected30d)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatCurrency(shop.balanceDue)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{shop.invoices30d}</td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/shops/${shop.id}`} className="text-sm font-medium text-gold-700 hover:underline">
                        Workspace
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      <PaginationBar
        page={safePage}
        pageSize={TABLE_PAGE_SIZE}
        total={rows.length}
        noun="shops"
        hrefForPage={(nextPage) => paginationHref('/commerce', query, nextPage)}
      />
    </div>
  );
}

export default async function CommercePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; sort?: string; dir?: string }>;
}) {
  const params = await searchParams;
  const page = parsePage(params.page);
  const sort = parseSortKey(params.sort, COMMERCE_SORT_KEYS, 'sales');
  const dir = parseDir(params.dir, COMMERCE_SORT_DIR[sort]);

  return (
    <PageFrame>
      <PageHeader
        eyebrow="Money"
        title="Commerce"
        subtitle="What shops sold and collected in the last 30 days. This is customer money, not SwarnaVyapar revenue."
      />
      <Suspense fallback={<PageSkeleton hideHeader metrics={4} panels={1} />}>
        <CommerceBody page={page} sort={sort} dir={dir} />
      </Suspense>
    </PageFrame>
  );
}
