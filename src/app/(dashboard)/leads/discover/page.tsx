import Link from 'next/link';
import { Suspense } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SERPAPI_FREE_WARN_AT } from '@/lib/lead-discovery';
import { formatNumber } from '@/lib/utils';
import {
  getAiSalesConfig,
  getDiscoveryAreaAnalytics,
  getDiscoveryFunnelStats,
  getSerpApiUsage,
  listDiscoveredLeads,
  listDiscoveryCities,
  listDiscoveryRuns,
  listMarketMapPoints,
  listSavedDiscoverySearches,
  type DiscoveryListFilters,
} from '@/services/lead-discovery.service';
import { Metric } from '../../_components/metric';
import { PageFrame } from '../../_components/page-frame';
import { PageHeader } from '../../_components/page-header';
import { AreaAnalytics } from './_components/area-analytics';
import { DiscoverFilters } from './_components/discover-filters';
import { DiscoverForm } from './_components/discover-form';
import { DiscoverToolbar } from './_components/discover-toolbar';
import { DiscoveredLeadsTable } from './_components/discovered-leads-table';
import { FunnelAnalytics } from './_components/funnel-analytics';
import { MarketMapDynamic } from './_components/map-dynamic';
import { RunHistory } from './_components/run-history';
import { PaginationBar } from '../../_components/pagination-bar';
import {
  TABLE_PAGE_SIZE,
  clampPage,
  parsePage,
  paginationHref,
  slicePage,
} from '@/lib/pagination';
import { parseDir, parseSortKey, sortHref, sortRows } from '@/lib/table-sort';

const AREA_SORT_KEYS = [
  'area',
  'shops',
  'digital_gap',
  'high_score',
  'avg_score',
  'opportunity',
] as const;
const AREA_SORT_DIR: Record<(typeof AREA_SORT_KEYS)[number], 'asc' | 'desc'> = {
  area: 'asc',
  shops: 'desc',
  digital_gap: 'desc',
  high_score: 'desc',
  avg_score: 'desc',
  opportunity: 'desc',
};
const RUN_SORT_KEYS = ['when', 'where', 'credits', 'saved', 'efficiency'] as const;
const RUN_SORT_DIR: Record<(typeof RUN_SORT_KEYS)[number], 'asc' | 'desc'> = {
  when: 'desc',
  where: 'asc',
  credits: 'desc',
  saved: 'desc',
  efficiency: 'desc',
};

export const dynamic = 'force-dynamic';

const RUN_PAGE_SIZE = 8;

function readParam(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  const trimmed = raw?.trim();
  return trimmed || undefined;
}

function discoverHref(
  filters: DiscoveryListFilters,
  extras: { areaPage?: number; runPage?: number },
  page = Number(filters.page) || 1
) {
  return paginationHref(
    '/leads/discover',
    {
      q: filters.q,
      city: filters.city,
      status: filters.status,
      contact: filters.contact,
      band: filters.band,
      digitalGap: filters.digitalGap,
      due: filters.due,
      sort: filters.sort,
      dir: filters.dir,
      areaSort: filters.areaSort,
      areaDir: filters.areaDir,
      runSort: filters.runSort,
      runDir: filters.runDir,
      areaPage: extras.areaPage && extras.areaPage > 1 ? String(extras.areaPage) : undefined,
      runPage: extras.runPage && extras.runPage > 1 ? String(extras.runPage) : undefined,
    },
    page
  );
}

export default async function LeadDiscoverPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filters: DiscoveryListFilters = {
    q: readParam(params.q),
    city: readParam(params.city),
    status: readParam(params.status),
    contact: readParam(params.contact),
    band: readParam(params.band),
    digitalGap: readParam(params.digitalGap),
    due: readParam(params.due),
    sort: readParam(params.sort),
    dir: readParam(params.dir),
    page: readParam(params.page),
    areaPage: readParam(params.areaPage),
    runPage: readParam(params.runPage),
    areaSort: readParam(params.areaSort),
    areaDir: readParam(params.areaDir),
    runSort: readParam(params.runSort),
    runDir: readParam(params.runDir),
  };

  const requestedAreaSort = filters.areaSort;
  const areaSort = parseSortKey(requestedAreaSort, AREA_SORT_KEYS, 'opportunity');
  const areaDir = parseDir(filters.areaDir, requestedAreaSort ? AREA_SORT_DIR[areaSort] : 'desc');
  const requestedRunSort = filters.runSort;
  const runSort = parseSortKey(requestedRunSort, RUN_SORT_KEYS, 'when');
  const runDir = parseDir(filters.runDir, requestedRunSort ? RUN_SORT_DIR[runSort] : 'desc');

  const [usage, board, latestRuns, allRuns, areas, mapPoints, aiConfig, cities, funnel, savedSearches] =
    await Promise.all([
      getSerpApiUsage(),
      listDiscoveredLeads(filters),
      listDiscoveryRuns(1, 0),
      listDiscoveryRuns(500, 0),
      getDiscoveryAreaAnalytics(),
      listMarketMapPoints(),
      getAiSalesConfig(),
      listDiscoveryCities(),
      getDiscoveryFunnelStats(),
      listSavedDiscoverySearches(),
    ]);

  const usageTone = usage.used >= SERPAPI_FREE_WARN_AT ? 'attention' : 'default';
  const sortedAreas = requestedAreaSort
    ? sortRows(
        areas,
        (row) => {
          if (areaSort === 'area') return `${row.city} ${row.neighbourhood || ''}`;
          if (areaSort === 'shops') return row.total;
          if (areaSort === 'digital_gap') return row.digitalGap;
          if (areaSort === 'high_score') return row.highScore;
          if (areaSort === 'avg_score') return row.avgScore;
          return row.opportunity;
        },
        areaDir
      )
    : areas;
  const areaPage = clampPage(parsePage(params.areaPage), sortedAreas.length, TABLE_PAGE_SIZE);
  const areaRows = slicePage(sortedAreas, areaPage, TABLE_PAGE_SIZE);
  const sortedRuns = requestedRunSort
    ? sortRows(
        allRuns.rows,
        (run) => {
          if (runSort === 'where') return `${run.city} ${run.neighbourhood || ''}`;
          if (runSort === 'credits') return run.billed;
          if (runSort === 'saved') return run.upserted;
          if (runSort === 'efficiency') {
            return run.billed > 0 ? run.upserted / run.billed : null;
          }
          return run.created_at;
        },
        runDir
      )
    : allRuns.rows;
  const runPage = clampPage(parsePage(params.runPage), sortedRuns.length, RUN_PAGE_SIZE);
  const runs = slicePage(sortedRuns, runPage, RUN_PAGE_SIZE);
  const lastRun = latestRuns.rows[0];
  const discoverQuery = {
    q: filters.q,
    city: filters.city,
    status: filters.status,
    contact: filters.contact,
    band: filters.band,
    digitalGap: filters.digitalGap,
    due: filters.due,
    sort: filters.sort,
    dir: filters.dir,
    page: board.page > 1 ? String(board.page) : undefined,
    areaPage: areaPage > 1 ? String(areaPage) : undefined,
    runPage: runPage > 1 ? String(runPage) : undefined,
    areaSort: requestedAreaSort,
    areaDir: requestedAreaSort ? areaDir : undefined,
    runSort: requestedRunSort,
    runDir: requestedRunSort ? runDir : undefined,
  };
  const lastEfficiency =
    lastRun && lastRun.billed > 0
      ? Math.round((lastRun.upserted / lastRun.billed) * 10) / 10
      : null;

  return (
    <PageFrame>
      <PageHeader
        eyebrow="People"
        title="Jewellery prospecting"
        subtitle="Pick an area on the OSM map (free config), scrape with SerpApi only on Discover, score digital-gap fit, and generate Gemini Hinglish scripts. Staging expires in 90 days — human outreach only."
        actions={
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex h-9 items-center rounded-md border border-ink-200 px-3 text-xs text-ink-500">
              AI {aiConfig.configured ? 'Gemini ready' : 'needs GEMINI_API_KEY'}
            </span>
            <Link
              href="/leads"
              className="inline-flex h-9 items-center rounded-md border border-ink-300 bg-white px-3 text-sm text-ink-700 hover:bg-ink-50"
            >
              Back to user leads
            </Link>
          </div>
        }
      />

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Metric
          label="SerpApi this month"
          value={`${usage.used}/${usage.limit}`}
          scope="Tracked billed searches (Free budget)"
          tone={usageTone}
        />
        <Metric
          label="Remaining"
          value={formatNumber(usage.remaining)}
          scope={`${usage.enrichRemainingToday} enrich left today`}
        />
        <Metric
          label="High-score"
          value={formatNumber(board.counts.high || 0)}
          scope={`${formatNumber(board.counts.digital_gap || 0)} with digital gap`}
          tone={(board.counts.high || 0) > 0 ? 'attention' : 'default'}
        />
        <Metric
          label="Follow-ups due"
          value={formatNumber(board.dueCount)}
          scope={
            lastEfficiency != null
              ? `Last run ${lastEfficiency} shops/credit`
              : `${formatNumber(board.counts.with_phone || 0)} with phone`
          }
          href="/leads/discover?due=1"
          tone={board.dueCount > 0 ? 'attention' : 'default'}
        />
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Run discovery</CardTitle>
        </CardHeader>
        <CardContent>
          <DiscoverForm
            remaining={usage.remaining}
            configured={usage.configured}
            savedSearches={savedSearches}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Funnel · pipeline & cost</CardTitle>
        </CardHeader>
        <CardContent>
          <FunnelAnalytics stats={funnel} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Market map · density & digital gap</CardTitle>
        </CardHeader>
        <CardContent>
          <MarketMapDynamic points={mapPoints} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Area opportunity ranking</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            <AreaAnalytics
              rows={areaRows}
              sort={requestedAreaSort ? areaSort : undefined}
              dir={areaDir}
              hrefs={{
                area: sortHref('/leads/discover', discoverQuery, 'area', requestedAreaSort, areaDir, AREA_SORT_DIR.area, { sort: 'areaSort', dir: 'areaDir', page: 'areaPage' }),
                shops: sortHref('/leads/discover', discoverQuery, 'shops', requestedAreaSort, areaDir, AREA_SORT_DIR.shops, { sort: 'areaSort', dir: 'areaDir', page: 'areaPage' }),
                digital_gap: sortHref('/leads/discover', discoverQuery, 'digital_gap', requestedAreaSort, areaDir, AREA_SORT_DIR.digital_gap, { sort: 'areaSort', dir: 'areaDir', page: 'areaPage' }),
                high_score: sortHref('/leads/discover', discoverQuery, 'high_score', requestedAreaSort, areaDir, AREA_SORT_DIR.high_score, { sort: 'areaSort', dir: 'areaDir', page: 'areaPage' }),
                avg_score: sortHref('/leads/discover', discoverQuery, 'avg_score', requestedAreaSort, areaDir, AREA_SORT_DIR.avg_score, { sort: 'areaSort', dir: 'areaDir', page: 'areaPage' }),
                opportunity: sortHref('/leads/discover', discoverQuery, 'opportunity', requestedAreaSort, areaDir, AREA_SORT_DIR.opportunity, { sort: 'areaSort', dir: 'areaDir', page: 'areaPage' }),
              }}
            />
            <PaginationBar
              page={areaPage}
              pageSize={TABLE_PAGE_SIZE}
              total={sortedAreas.length}
              noun="areas"
              hrefForPage={(nextPage) =>
                paginationHref('/leads/discover', discoverQuery, nextPage, 'areaPage')
              }
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent runs · cost efficiency</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            <RunHistory
              runs={runs}
              sort={requestedRunSort ? runSort : undefined}
              dir={runDir}
              hrefs={{
                when: sortHref('/leads/discover', discoverQuery, 'when', requestedRunSort, runDir, RUN_SORT_DIR.when, { sort: 'runSort', dir: 'runDir', page: 'runPage' }),
                where: sortHref('/leads/discover', discoverQuery, 'where', requestedRunSort, runDir, RUN_SORT_DIR.where, { sort: 'runSort', dir: 'runDir', page: 'runPage' }),
                credits: sortHref('/leads/discover', discoverQuery, 'credits', requestedRunSort, runDir, RUN_SORT_DIR.credits, { sort: 'runSort', dir: 'runDir', page: 'runPage' }),
                saved: sortHref('/leads/discover', discoverQuery, 'saved', requestedRunSort, runDir, RUN_SORT_DIR.saved, { sort: 'runSort', dir: 'runDir', page: 'runPage' }),
                efficiency: sortHref('/leads/discover', discoverQuery, 'efficiency', requestedRunSort, runDir, RUN_SORT_DIR.efficiency, { sort: 'runSort', dir: 'runDir', page: 'runPage' }),
              }}
            />
            <PaginationBar
              page={runPage}
              pageSize={RUN_PAGE_SIZE}
              total={sortedRuns.length}
              noun="runs"
              hrefForPage={(nextPage) =>
                paginationHref('/leads/discover', discoverQuery, nextPage, 'runPage')
              }
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">
              Prospects ({formatNumber(board.total)})
            </CardTitle>
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-xs text-ink-400">
                New {board.counts.new || 0} · Contacted {board.counts.contacted || 0} · Demo{' '}
                {board.counts.demo || 0} · Qualified {board.counts.qualified || 0}
              </p>
              <DiscoverToolbar />
            </div>
          </div>
          <Suspense fallback={<p className="text-xs text-ink-400">Loading filters…</p>}>
            <DiscoverFilters cities={cities.length ? cities : ['Lucknow']} />
          </Suspense>
        </CardHeader>
        <CardContent>
          <DiscoveredLeadsTable rows={board.rows} filters={filters} />
          <div className="mt-4">
            <PaginationBar
              page={board.page}
              pageSize={board.pageSize}
              total={board.total}
              noun="prospects"
              hrefForPage={(nextPage) =>
                discoverHref(filters, { areaPage, runPage }, nextPage)
              }
            />
          </div>
        </CardContent>
      </Card>
    </PageFrame>
  );
}
