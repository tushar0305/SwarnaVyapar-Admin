import { Flag, TrendingUp, TrendingDown } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  getAllFeatureFlags,
  getFeatureFlagsStatistics,
  getAllFeatureOverrides,
} from '@/services/feature-flags.service';
import { getLivePlans } from '@/services/plan-entitlements.service';
import { CreateFeatureFlag } from './_components/create-feature-flag';
import { FeatureActions } from './_components/feature-actions';
import {
  FeatureOverrideForm,
  RemoveFeatureOverride,
} from './_components/feature-override-form';
import { SyncPlanFeatures } from './_components/sync-plan-features';
import { PageHeader } from '../_components/page-header';
import {
  PLAN_FEATURE_DESCRIPTIONS,
  PLAN_FEATURE_KEYS,
  PLAN_FEATURE_LABELS,
  PLAN_LIMIT_KEYS,
  PLAN_LIMIT_LABELS,
  formatPlanLimit,
} from '@/lib/plan-catalog';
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

export const dynamic = 'force-dynamic';

const FLAG_SORT_KEYS = ['feature', 'key', 'status', 'rollout'] as const;
const FLAG_SORT_DIR: Record<(typeof FLAG_SORT_KEYS)[number], 'asc' | 'desc'> = {
  feature: 'asc',
  key: 'asc',
  status: 'desc',
  rollout: 'desc',
};

function limitSortValue(value: number | null | undefined) {
  if (value == null) return null;
  if (value < 0) return Number.POSITIVE_INFINITY;
  return value;
}

export default async function FeaturesPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    overridePage?: string;
    sort?: string;
    dir?: string;
    featureSort?: string;
    featureDir?: string;
    limitSort?: string;
    limitDir?: string;
  }>;
}) {
  const params = await searchParams;
  const [flags, stats, overrides, plans] = await Promise.all([
    getAllFeatureFlags(),
    getFeatureFlagsStatistics(),
    getAllFeatureOverrides().catch(() => []),
    getLivePlans().catch(() => []),
  ]);

  const requestedFlagSort = Array.isArray(params.sort) ? params.sort[0] : params.sort;
  const flagSort = parseSortKey(requestedFlagSort, FLAG_SORT_KEYS, 'feature');
  const flagDir = parseDir(params.dir, requestedFlagSort ? FLAG_SORT_DIR[flagSort] : 'asc');
  const featureSortKeys = ['feature', ...plans.map((plan) => plan.id)];
  const featureSort = parseSortKey(
    Array.isArray(params.featureSort) ? params.featureSort[0] : params.featureSort,
    featureSortKeys,
    'feature'
  );
  const featureDir = parseDir(params.featureDir, 'asc');
  const limitSortKeys = ['limit', ...plans.map((plan) => plan.id)];
  const limitSort = parseSortKey(
    Array.isArray(params.limitSort) ? params.limitSort[0] : params.limitSort,
    limitSortKeys,
    'limit'
  );
  const limitDir = parseDir(params.limitDir, limitSort === 'limit' ? 'asc' : 'desc');

  const catalogFlags = [...flags].sort((a, b) => {
    const ai = PLAN_FEATURE_KEYS.indexOf(a.feature_key as (typeof PLAN_FEATURE_KEYS)[number]);
    const bi = PLAN_FEATURE_KEYS.indexOf(b.feature_key as (typeof PLAN_FEATURE_KEYS)[number]);
    if (ai === -1 && bi === -1) return a.name.localeCompare(b.name);
    if (ai === -1) return 1;
    if (bi === -1) return -1;
    return ai - bi;
  });
  const sortedFlags = requestedFlagSort
    ? sortRows(
        catalogFlags,
        (flag) => {
          if (flagSort === 'key') return flag.feature_key;
          if (flagSort === 'status') return flag.is_enabled_globally;
          if (flagSort === 'rollout') return flag.rollout_percentage;
          return flag.name;
        },
        flagDir
      )
    : catalogFlags;
  const flagPage = clampPage(parsePage(params.page), sortedFlags.length, TABLE_PAGE_SIZE);
  const pageFlags = slicePage(sortedFlags, flagPage, TABLE_PAGE_SIZE);
  const overridePage = clampPage(
    parsePage(params.overridePage),
    overrides.length,
    TABLE_PAGE_SIZE
  );
  const pageOverrides = slicePage(overrides, overridePage, TABLE_PAGE_SIZE);

  const requestedFeatureSort = Array.isArray(params.featureSort)
    ? params.featureSort[0]
    : params.featureSort;
  const requestedLimitSort = Array.isArray(params.limitSort) ? params.limitSort[0] : params.limitSort;
  const featureKeys = requestedFeatureSort
    ? sortRows(
        [...PLAN_FEATURE_KEYS],
        (key) => {
          if (featureSort === 'feature') return PLAN_FEATURE_LABELS[key];
          const plan = plans.find((row) => row.id === featureSort);
          return plan ? Boolean(plan.features[key]) : PLAN_FEATURE_LABELS[key];
        },
        featureDir
      )
    : [...PLAN_FEATURE_KEYS];
  const limitKeys = requestedLimitSort
    ? sortRows(
        [...PLAN_LIMIT_KEYS],
        (key) => {
          if (limitSort === 'limit') return PLAN_LIMIT_LABELS[key];
          const plan = plans.find((row) => row.id === limitSort);
          return plan ? limitSortValue(plan.limits[key]) : PLAN_LIMIT_LABELS[key];
        },
        limitDir
      )
    : [...PLAN_LIMIT_KEYS];

  const sharedQuery = {
    page: flagPage > 1 ? String(flagPage) : undefined,
    overridePage: overridePage > 1 ? String(overridePage) : undefined,
    sort: requestedFlagSort ? flagSort : undefined,
    dir: requestedFlagSort ? flagDir : undefined,
    featureSort: requestedFeatureSort || undefined,
    featureDir: requestedFeatureSort ? featureDir : undefined,
    limitSort: requestedLimitSort || undefined,
    limitDir: requestedLimitSort ? limitDir : undefined,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Product"
        title="Feature flags"
        subtitle="Live entitlements follow the current SwarnaVyapar plans. A flag that is off is a global kill. Shop overrides need a matching flag key."
        actions={
          <>
            <SyncPlanFeatures />
            <CreateFeatureFlag />
          </>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Live plan entitlements</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {plans.length === 0 ? (
            <p className="text-sm text-ink-500">Could not load plans.</p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b">
                      <SortHeader
                        label="Feature"
                        href={sortHref(
                          '/features',
                          sharedQuery,
                          'feature',
                          requestedFeatureSort,
                          featureDir,
                          'asc',
                          { sort: 'featureSort', dir: 'featureDir', page: 'page' }
                        )}
                        active={Boolean(requestedFeatureSort) && featureSort === 'feature'}
                        dir={featureDir}
                      />
                      {plans.map((plan) => (
                        <SortHeader
                          key={plan.id}
                          label={plan.name}
                          href={sortHref(
                            '/features',
                            sharedQuery,
                            plan.id,
                            requestedFeatureSort,
                            featureDir,
                            'desc',
                            { sort: 'featureSort', dir: 'featureDir', page: 'page' }
                          )}
                          active={Boolean(requestedFeatureSort) && featureSort === plan.id}
                          dir={featureDir}
                        />
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-50">
                    {featureKeys.map((key) => (
                      <tr key={key}>
                        <td className="px-3 py-2 text-sm text-ink-900">
                          <div>{PLAN_FEATURE_LABELS[key]}</div>
                          <div className="text-xs text-ink-500">{PLAN_FEATURE_DESCRIPTIONS[key]}</div>
                        </td>
                        {plans.map((plan) => (
                          <td key={plan.id} className="px-3 py-2 text-sm">
                            {key === 'google_reviews' && !plan.features[key] ? (
                              <span className="text-ink-500">₹499 once</span>
                            ) : plan.features[key] ? (
                              <span className="text-emerald-700">
                                {key === 'google_reviews' ? 'Included' : 'On'}
                              </span>
                            ) : (
                              <span className="text-ink-400">Off</span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b">
                      <SortHeader
                        label="Limit"
                        href={sortHref(
                          '/features',
                          sharedQuery,
                          'limit',
                          requestedLimitSort,
                          limitDir,
                          'asc',
                          { sort: 'limitSort', dir: 'limitDir', page: 'page' }
                        )}
                        active={Boolean(requestedLimitSort) && limitSort === 'limit'}
                        dir={limitDir}
                      />
                      {plans.map((plan) => (
                        <SortHeader
                          key={plan.id}
                          label={plan.name}
                          href={sortHref(
                            '/features',
                            sharedQuery,
                            plan.id,
                            requestedLimitSort,
                            limitDir,
                            'desc',
                            { sort: 'limitSort', dir: 'limitDir', page: 'page' }
                          )}
                          active={Boolean(requestedLimitSort) && limitSort === plan.id}
                          dir={limitDir}
                        />
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-50">
                    {limitKeys.map((key) => (
                      <tr key={key}>
                        <td className="px-3 py-2 text-sm text-ink-900">
                          {PLAN_LIMIT_LABELS[key]}
                        </td>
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
            </>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-ink-600">
              Total Flags
            </CardTitle>
            <Flag className="w-4 h-4 text-ink-500" />
          </CardHeader>
          <CardContent>
            <div className="tnum text-xl font-semibold">{stats.total}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-ink-600">
              Available
            </CardTitle>
            <TrendingUp className="w-4 h-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="tnum text-xl font-semibold text-emerald-600">
              {stats.enabled_globally}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-ink-600">
              Globally killed
            </CardTitle>
            <TrendingDown className="w-4 h-4 text-ink-500" />
          </CardHeader>
          <CardContent>
            <div className="tnum text-xl font-semibold text-ink-600">
              {stats.disabled_globally}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-ink-600">
              Shop Overrides
            </CardTitle>
            <Flag className="w-4 h-4 text-gold-700" />
          </CardHeader>
          <CardContent>
            <div className="tnum text-xl font-semibold text-gold-700">
              {stats.active_overrides}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Shop override</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {flags.length === 0 ? (
            <p className="text-sm text-ink-500">
              Sync plan features first. Shop overrides can only target keys that exist in feature flags.
            </p>
          ) : (
            <FeatureOverrideForm
              flags={PLAN_FEATURE_KEYS.filter((key) =>
                flags.some((flag) => flag.feature_key === key)
              ).map((key) => ({
                feature_key: key,
                name: flags.find((flag) => flag.feature_key === key)?.name || PLAN_FEATURE_LABELS[key],
              }))}
            />
          )}
          {overrides.length === 0 ? (
            <p className="text-sm text-ink-500">No shop overrides yet.</p>
          ) : (
            <div className="space-y-3">
              <ul className="divide-y divide-ink-50">
                {pageOverrides.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink-900">
                        {(Array.isArray(row.shop) ? row.shop[0]?.shop_name : row.shop?.shop_name) ||
                          'Shop'}{' '}
                        · {row.feature_key}
                      </p>
                      <p className="text-xs text-ink-500">
                        {row.is_enabled ? 'On' : 'Off'}
                        {row.reason ? ` · ${row.reason}` : ''}
                      </p>
                    </div>
                    <RemoveFeatureOverride id={row.id} />
                  </li>
                ))}
              </ul>
              <PaginationBar
                page={overridePage}
                pageSize={TABLE_PAGE_SIZE}
                total={overrides.length}
                noun="overrides"
                hrefForPage={(nextPage) =>
                  paginationHref(
                    '/features',
                    {
                      page: flagPage > 1 ? String(flagPage) : undefined,
                      sort: requestedFlagSort ? flagSort : undefined,
                      dir: requestedFlagSort ? flagDir : undefined,
                      featureSort: requestedFeatureSort || undefined,
                      featureDir: requestedFeatureSort ? featureDir : undefined,
                      limitSort: requestedLimitSort || undefined,
                      limitDir: requestedLimitSort ? limitDir : undefined,
                    },
                    nextPage,
                    'overridePage'
                  )
                }
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Feature Flags Table */}
      <Card>
        <CardHeader>
          <CardTitle>Feature Flags</CardTitle>
        </CardHeader>
        <CardContent>
          {flags.length === 0 ? (
            <div className="text-center py-12">
              <Flag className="w-12 h-12 text-ink-400 mx-auto mb-4" />
              <p className="text-ink-600 font-medium">No kill switches yet</p>
              <p className="text-sm text-ink-500 mt-1">
                Sync plan features to add the live entitlement keys. Leave them available unless you need a global kill.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b">
                    <SortHeader
                      label="Feature"
                      href={sortHref('/features', sharedQuery, 'feature', requestedFlagSort, flagDir, FLAG_SORT_DIR.feature)}
                      active={Boolean(requestedFlagSort) && flagSort === 'feature'}
                      dir={flagDir}
                    />
                    <SortHeader
                      label="Key"
                      href={sortHref('/features', sharedQuery, 'key', requestedFlagSort, flagDir, FLAG_SORT_DIR.key)}
                      active={Boolean(requestedFlagSort) && flagSort === 'key'}
                      dir={flagDir}
                    />
                    <SortHeader
                      label="Status"
                      href={sortHref('/features', sharedQuery, 'status', requestedFlagSort, flagDir, FLAG_SORT_DIR.status)}
                      active={Boolean(requestedFlagSort) && flagSort === 'status'}
                      dir={flagDir}
                    />
                    <SortHeader
                      label="Rollout"
                      href={sortHref('/features', sharedQuery, 'rollout', requestedFlagSort, flagDir, FLAG_SORT_DIR.rollout)}
                      active={Boolean(requestedFlagSort) && flagSort === 'rollout'}
                      dir={flagDir}
                    />
                    <th className="whitespace-nowrap px-3 py-2 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-500">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-50">
                  {pageFlags.map((flag) => (
                    <tr key={flag.id} className="hover:bg-ink-50 transition-colors">
                      <td className="px-3 py-2.5">
                        <div>
                          <p className="font-medium text-ink-900">{flag.name}</p>
                          {flag.description && (
                            <p className="text-sm text-ink-500 mt-1">
                              {flag.description}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <code className="text-xs bg-ink-100 px-2 py-1 rounded">
                          {flag.feature_key}
                        </code>
                      </td>
                      <td className="px-3 py-2.5">
                        {flag.is_enabled_globally ? (
                          <Badge variant="success" className="gap-1">
                            <div className="w-2 h-2 rounded-full bg-emerald-500" />
                            Available
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="gap-1">
                            <div className="w-2 h-2 rounded-full bg-ink-400" />
                            Killed
                          </Badge>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="w-24 bg-ink-200 rounded-full h-2">
                            <div
                              className="h-2 rounded-full bg-gold-500"
                              style={{ width: `${flag.rollout_percentage}%` }}
                            />
                          </div>
                          <span className="text-sm text-ink-600">
                            {flag.rollout_percentage}%
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <FeatureActions flag={flag} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {flags.length > 0 ? (
            <div className="mt-4">
              <PaginationBar
                page={flagPage}
                pageSize={TABLE_PAGE_SIZE}
                total={sortedFlags.length}
                noun="flags"
                hrefForPage={(nextPage) =>
                  paginationHref(
                    '/features',
                    {
                      overridePage: overridePage > 1 ? String(overridePage) : undefined,
                      sort: requestedFlagSort ? flagSort : undefined,
                      dir: requestedFlagSort ? flagDir : undefined,
                      featureSort: requestedFeatureSort || undefined,
                      featureDir: requestedFeatureSort ? featureDir : undefined,
                      limitSort: requestedLimitSort || undefined,
                      limitDir: requestedLimitSort ? limitDir : undefined,
                    },
                    nextPage
                  )
                }
              />
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
