'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ShopPicker } from '../../_components/shop-picker';
import {
  PLAN_LIMIT_KEYS,
  PLAN_LIMIT_LABELS,
  formatPlanLimit,
  type PlanLimitKey,
} from '@/lib/plan-catalog';
import {
  createLimitOverride,
  getShopLimitContext,
  resetShopLimitOverride,
  type ShopLimitContext,
} from '@/services/limit-management.service';
import { SortHeader } from '../../_components/sort-header';
import { nextSortState, sortRows, type SortDir } from '@/lib/table-sort';

const EDITOR_SORT_KEYS = ['limit', 'plan', 'shop'] as const;
type EditorSortKey = (typeof EDITOR_SORT_KEYS)[number];
const EDITOR_SORT_DIR: Record<EditorSortKey, SortDir> = {
  limit: 'asc',
  plan: 'desc',
  shop: 'desc',
};

function numericLimit(value: number): number {
  return value < 0 ? Number.POSITIVE_INFINITY : value;
}

const emptyDrafts = () =>
  Object.fromEntries(PLAN_LIMIT_KEYS.map((key) => [key, ''])) as Record<PlanLimitKey, string>;

function draftsFromContext(context: ShopLimitContext | null) {
  const next = emptyDrafts();
  for (const row of context?.overrides || []) {
    if (row.active) next[row.limit_key] = String(row.override_value);
  }
  return next;
}

function inputPlaceholder(value: number): string {
  if (value < 0) return 'Unlimited';
  return String(value);
}

export function ShopLimitEditor({
  initialShopId,
  initialShopName,
  initialContext,
}: {
  initialShopId?: string;
  initialShopName?: string;
  initialContext?: ShopLimitContext | null;
}) {
  const router = useRouter();
  const [shopId, setShopId] = useState(initialShopId || '');
  const [shopName, setShopName] = useState(initialShopName || '');
  const [context, setContext] = useState<ShopLimitContext | null>(initialContext || null);
  const [drafts, setDrafts] = useState(() => draftsFromContext(initialContext || null));
  const [reason, setReason] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingShop, setLoadingShop] = useState(false);
  const [sort, setSort] = useState<EditorSortKey | undefined>();
  const [dir, setDir] = useState<SortDir>('asc');

  useEffect(() => {
    if (!shopId) {
      setContext(null);
      setDrafts(emptyDrafts());
      return;
    }
    if (initialContext && initialContext.shopId === shopId) {
      setContext(initialContext);
      setDrafts(draftsFromContext(initialContext));
      return;
    }
    let cancelled = false;
    setLoadingShop(true);
    void getShopLimitContext(shopId)
      .then((next) => {
        if (cancelled) return;
        setContext(next);
        setShopName(next.shopName);
        setDrafts(draftsFromContext(next));
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        toast.error(error instanceof Error ? error.message : 'Could not load this shop');
      })
      .finally(() => {
        if (!cancelled) setLoadingShop(false);
      });
    return () => {
      cancelled = true;
    };
  }, [shopId, initialContext]);

  function selectShop(shop: { id: string; name: string }) {
    setShopId(shop.id);
    setShopName(shop.name);
    setReason('');
    if (shop.id) router.replace(`/limits?shopId=${shop.id}`);
    else router.replace('/limits');
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!shopId) {
      toast.error('Choose a shop first');
      return;
    }
    if (!reason.trim()) {
      toast.error('Write why these limits are changing');
      return;
    }

    const limits: Partial<Record<PlanLimitKey, number>> = {};
    for (const key of PLAN_LIMIT_KEYS) {
      const raw = drafts[key].trim();
      if (!raw) continue;
      const value = Number(raw);
      if (!Number.isInteger(value) || value < -1) {
        toast.error(`${PLAN_LIMIT_LABELS[key]} must be -1 or a whole number`);
        return;
      }
      const current = context?.overrides.find((row) => row.limit_key === key && row.active);
      if (!current || current.override_value !== value) limits[key] = value;
    }

    if (Object.keys(limits).length === 0) {
      toast.error('Change at least one limit, or reset a row back to the plan');
      return;
    }

    setLoading(true);
    const result = await createLimitOverride({
      shopId,
      limits,
      expiresAt: expiresAt || undefined,
      reason: reason.trim(),
    });
    setLoading(false);
    if (result.success) {
      toast.success(`Saved limits for ${shopName || context?.shopName || 'this shop'}`);
      setReason('');
      router.refresh();
    } else {
      toast.error(result.error || 'Could not save the limits');
    }
  }

  async function resetLimit(key: PlanLimitKey) {
    if (!shopId) return;
    setLoading(true);
    const result = await resetShopLimitOverride(shopId, key);
    setLoading(false);
    if (result.success) {
      toast.success(`${PLAN_LIMIT_LABELS[key]} is back on the plan default`);
      setDrafts((current) => ({ ...current, [key]: '' }));
      router.refresh();
    } else {
      toast.error(result.error || 'Could not reset that limit');
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div>
          <label className="text-sm font-medium text-ink-900">Shop</label>
          <div className="mt-1">
            <ShopPicker shopId={shopId} shopName={shopName} onChange={selectShop} />
          </div>
        </div>
        <div className="rounded-md border border-ink-100 bg-ink-50 px-3 py-2 text-sm text-ink-700">
          {loadingShop ? (
            'Loading this shop’s plan…'
          ) : context ? (
            <>
              Current plan: <strong>{context.planName}</strong>
              {context.overrides.some((row) => row.active)
                ? ` · ${context.overrides.filter((row) => row.active).length} custom limit${
                    context.overrides.filter((row) => row.active).length === 1 ? '' : 's'
                  }`
                : ' · using plan defaults'}
              {context.accessNote ? (
                <span className="mt-1 block text-xs text-ink-500">{context.accessNote}</span>
              ) : null}
            </>
          ) : (
            'Pick a shop to see its plan limits and set only the ones that should change.'
          )}
        </div>
      </div>

      {context ? (
        <>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b">
                  <SortHeader
                    label="Limit"
                    active={sort === 'limit'}
                    dir={dir}
                    onClick={() => {
                      const next = nextSortState(sort, dir, 'limit', EDITOR_SORT_DIR.limit);
                      setSort(next.sort as EditorSortKey);
                      setDir(next.dir);
                    }}
                  />
                  <SortHeader
                    label="Plan"
                    active={sort === 'plan'}
                    dir={dir}
                    onClick={() => {
                      const next = nextSortState(sort, dir, 'plan', EDITOR_SORT_DIR.plan);
                      setSort(next.sort as EditorSortKey);
                      setDir(next.dir);
                    }}
                  />
                  <SortHeader
                    label="Shop now"
                    active={sort === 'shop'}
                    dir={dir}
                    onClick={() => {
                      const next = nextSortState(sort, dir, 'shop', EDITOR_SORT_DIR.shop);
                      setSort(next.sort as EditorSortKey);
                      setDir(next.dir);
                    }}
                  />
                  <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-500">
                    New value
                  </th>
                  <th className="px-3 py-2 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-500">
                    Reset
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-50">
                {(sort
                  ? sortRows(
                      [...PLAN_LIMIT_KEYS],
                      (key) => {
                        const override = context.overrides.find(
                          (row) => row.limit_key === key && row.active
                        );
                        const effective = override
                          ? override.override_value
                          : context.planLimits[key];
                        if (sort === 'plan') return numericLimit(context.planLimits[key]);
                        if (sort === 'shop') return numericLimit(effective);
                        return PLAN_LIMIT_LABELS[key];
                      },
                      dir
                    )
                  : PLAN_LIMIT_KEYS
                ).map((key) => {
                  const override = context.overrides.find(
                    (row) => row.limit_key === key && row.active
                  );
                  const expired = context.overrides.find(
                    (row) => row.limit_key === key && !row.active
                  );
                  const effective = override ? override.override_value : context.planLimits[key];
                  return (
                    <tr key={key}>
                      <td className="px-3 py-2 text-sm text-ink-900">{PLAN_LIMIT_LABELS[key]}</td>
                      <td className="tnum px-3 py-2 text-sm text-ink-600">
                        {formatPlanLimit(context.planLimits[key])}
                      </td>
                      <td className="tnum px-3 py-2 text-sm text-ink-900">
                        {formatPlanLimit(effective)}
                        {override ? (
                          <span className="ml-2 text-xs text-gold-700">Custom</span>
                        ) : expired ? (
                          <span className="ml-2 text-xs text-ink-500">Expired</span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <Input
                            type="number"
                            min="-1"
                            step="1"
                            value={drafts[key]}
                            onChange={(event) =>
                              setDrafts((current) => ({ ...current, [key]: event.target.value }))
                            }
                            placeholder={inputPlaceholder(effective)}
                            className="h-9 w-28"
                            aria-label={`New ${PLAN_LIMIT_LABELS[key]}`}
                          />
                          <button
                            type="button"
                            className="text-xs font-medium text-ink-600 hover:underline"
                            onClick={() =>
                              setDrafts((current) => ({ ...current, [key]: '-1' }))
                            }
                          >
                            Unlimited
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right">
                        {override || expired ? (
                          <button
                            type="button"
                            className="text-xs font-medium text-gold-700 hover:underline"
                            disabled={loading}
                            onClick={() => void resetLimit(key)}
                          >
                            Use plan
                          </button>
                        ) : (
                          <span className="text-xs text-ink-400">Plan</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-ink-500">
            Leave a new value blank to keep what the shop has now. Use Unlimited, or type -1, for no
            cap. Only changed rows are saved.
          </p>

          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-sm text-ink-700">
              Reason
              <Input
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Onboarding extra stock, 14 days"
                className="mt-1"
                required
              />
            </label>
            <label className="text-sm text-ink-700">
              Expires
              <Input
                type="datetime-local"
                value={expiresAt}
                onChange={(event) => setExpiresAt(event.target.value)}
                className="mt-1"
              />
              <span className="mt-1 block text-xs text-ink-500">
                Leave empty to keep the override until you reset it.
              </span>
            </label>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={loading || loadingShop}>
              {loading ? 'Saving…' : 'Save changed limits'}
            </Button>
          </div>
        </>
      ) : null}
    </form>
  );
}
