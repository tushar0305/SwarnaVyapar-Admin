import { Suspense } from 'react';
import Link from 'next/link';
import { getAllShops } from '@/services/shop-management.service';
import { loadClampedPage, parsePage, paginationHref } from '@/lib/pagination';
import { parseDir, parseSortKey, sortHref } from '@/lib/table-sort';
import { ShopsTable } from './_components/shops-table';
import { PageHeader } from '../_components/page-header';
import { PageFrame } from '../_components/page-frame';
import { PageSkeleton } from '../_components/page-skeleton';
import { PaginationBar } from '../_components/pagination-bar';

export const dynamic = 'force-dynamic';

const SHOP_SORT_KEYS = ['shop', 'contact', 'status', 'health', 'created', 'last_active'] as const;
const SHOP_SORT_DIR: Record<(typeof SHOP_SORT_KEYS)[number], 'asc' | 'desc'> = {
  shop: 'asc',
  contact: 'asc',
  status: 'desc',
  health: 'desc',
  created: 'desc',
  last_active: 'desc',
};

async function ShopsData({
  q,
  status,
  page,
  sort,
  dir,
}: {
  q?: string;
  status?: 'active' | 'suspended' | 'all';
  page: number;
  sort: (typeof SHOP_SORT_KEYS)[number];
  dir: 'asc' | 'desc';
}) {
  const pageSize = 50;
  const loaded = await loadClampedPage(page, pageSize, async (offset, limit) => {
    const result = await getAllShops({
      limit,
      offset,
      search: q,
      status: status && status !== 'all' ? status : undefined,
      sort,
      dir,
    });
    return { rows: result.shops, total: result.total };
  });

  const query = {
    q,
    status: status !== 'all' ? status : undefined,
    sort,
    dir,
  };

  return (
    <div className="space-y-4">
      <ShopsTable
        shops={loaded.rows}
        sort={sort}
        dir={dir}
        hrefs={{
          shop: sortHref('/shops', query, 'shop', sort, dir, SHOP_SORT_DIR.shop),
          contact: sortHref('/shops', query, 'contact', sort, dir, SHOP_SORT_DIR.contact),
          status: sortHref('/shops', query, 'status', sort, dir, SHOP_SORT_DIR.status),
          health: sortHref('/shops', query, 'health', sort, dir, SHOP_SORT_DIR.health),
          created: sortHref('/shops', query, 'created', sort, dir, SHOP_SORT_DIR.created),
          last_active: sortHref('/shops', query, 'last_active', sort, dir, SHOP_SORT_DIR.last_active),
        }}
      />
      <PaginationBar
        page={loaded.page}
        pageSize={pageSize}
        total={loaded.total}
        noun="shops"
        hrefForPage={(nextPage) => paginationHref('/shops', query, nextPage)}
      />
    </div>
  );
}

export default async function ShopsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string; sort?: string; dir?: string }>;
}) {
  const params = await searchParams;
  const q = params.q?.trim() || undefined;
  const status =
    params.status === 'active' || params.status === 'suspended' ? params.status : 'all';
  const page = parsePage(params.page);
  const sort = parseSortKey(params.sort, SHOP_SORT_KEYS, 'created');
  const dir = parseDir(params.dir, SHOP_SORT_DIR[sort]);

  return (
    <PageFrame>
      <PageHeader
        title="Shops"
        subtitle="Find a tenant, then open it to change access or plan."
        actions={
          <>
            <a
              href="/api/export/tenants"
              className="inline-flex h-9 items-center rounded-md border border-ink-300 bg-white px-3 text-sm font-medium text-ink-800 hover:border-ink-500 hover:bg-ink-50"
            >
              Export CSV
            </a>
            <Link
              href="/activation"
              className="inline-flex h-9 items-center text-sm font-medium text-gold-700 hover:underline"
            >
              Activation cohorts
            </Link>
          </>
        }
      />

      <form action="/shops" className="flex w-full flex-wrap gap-2">
        <input type="hidden" name="sort" value={sort} />
        <input type="hidden" name="dir" value={dir} />
        <input
          name="q"
          defaultValue={q ?? ''}
          placeholder="Name, phone, or email"
          className="h-9 min-w-[220px] flex-1 rounded-md border border-ink-300 bg-white px-3 text-sm"
        />
        <select
          name="status"
          defaultValue={status}
          className="h-9 rounded-md border border-ink-300 bg-white px-3 text-sm"
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
        <button
          type="submit"
          className="h-9 rounded-md bg-ink-900 px-4 text-sm font-medium text-white"
        >
          Search
        </button>
      </form>

      <Suspense fallback={<PageSkeleton hideHeader metrics={0} panels={1} />}>
        <ShopsData q={q} status={status} page={page} sort={sort} dir={dir} />
      </Suspense>
    </PageFrame>
  );
}
