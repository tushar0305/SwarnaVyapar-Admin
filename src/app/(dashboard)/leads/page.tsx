import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  PIPELINE_LABEL,
  type LeadSortKey,
  type PipelineStatus,
} from '@/lib/lead-score';
import { formatNumber } from '@/lib/utils';
import {
  getLeadBoard,
  type LeadListFilters,
  type LeadRow,
} from '@/services/lead-intelligence.service';
import { getCurrentAdmin } from '@/services/admin-auth.service';
import { isSalesOnly } from '@/lib/admin-access';
import { Metric } from '../_components/metric';
import { PageHeader } from '../_components/page-header';
import { PageFrame } from '../_components/page-frame';
import { EmptyState } from '../_components/empty-state';
import { LeadFilters } from './_components/lead-filters';
import { LeadsBoard } from './_components/leads-board';
import { PaginationBar } from '../_components/pagination-bar';

export const dynamic = 'force-dynamic';

const PIPELINE_VARIANT: Record<
  PipelineStatus,
  'outline' | 'secondary' | 'info' | 'gold' | 'warning' | 'success' | 'destructive'
> = {
  unreviewed: 'outline',
  new: 'secondary',
  contacted: 'info',
  callback: 'warning',
  no_answer: 'secondary',
  interested: 'gold',
  not_interested: 'destructive',
  demo: 'warning',
  converted: 'success',
  lost: 'destructive',
};

const TABLE_COLUMNS: { key: LeadSortKey; label: string; className?: string }[] = [
  { key: 'person', label: 'Person' },
  { key: 'shop', label: 'Shop' },
  { key: 'signed_up', label: 'Signed up' },
  { key: 'last_active', label: 'Last active' },
  { key: 'score', label: 'Score' },
  { key: 'status', label: 'Status' },
  { key: 'owner', label: 'Assigned', className: 'min-w-[140px]' },
  { key: 'follow_up', label: 'Follow-up', className: 'min-w-[180px]' },
  { key: 'note', label: 'Note', className: 'min-w-[180px]' },
  { key: 'next', label: 'Next' },
];

function readParam(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  const trimmed = raw?.trim();
  return trimmed ? trimmed : undefined;
}

function queryHref(filters: LeadListFilters, page?: number) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (!value || key === 'page') continue;
    params.set(key, value);
  }
  if (page && page > 1) params.set('page', String(page));
  const query = params.toString();
  return query ? `/leads?${query}` : '/leads';
}

function sortHref(filters: LeadListFilters, key: LeadSortKey) {
  const active = filters.sort === key;
  const nextDir = active && filters.dir !== 'asc' ? 'asc' : 'desc';
  return queryHref({ ...filters, sort: key, dir: nextDir, page: undefined }, 1);
}

function displayName(row: LeadRow) {
  return row.name || row.email || 'Unnamed account';
}

function LeadIdentity({ row }: { row: LeadRow }) {
  return (
    <div className="min-w-0">
      <Link href={`/leads/${row.id}`} className="font-medium text-ink-900 hover:text-gold-700">
        {displayName(row)}
      </Link>
      <p className="truncate text-xs text-ink-500">
        {row.name && row.email ? row.email : row.role || 'No shop role'}
        {row.highIntent ? ' · High intent' : ''}
      </p>
      {row.reasons[0] ? (
        <p className="mt-1 line-clamp-2 text-xs text-ink-600">
          {row.reasons
            .slice(0, 2)
            .map((reason) => reason.text)
            .join(' · ')}
        </p>
      ) : (
        <p className="mt-1 text-xs text-ink-500">No scored actions yet</p>
      )}
    </div>
  );
}

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filters: LeadListFilters = {
    q: readParam(params.q),
    joined: readParam(params.joined),
    pipeline: readParam(params.pipeline),
    band: readParam(params.band),
    intent: readParam(params.intent),
    joinedAs: readParam(params.joinedAs),
    cohort: readParam(params.cohort),
    plan: readParam(params.plan),
    whatsapp: readParam(params.whatsapp),
    owner: readParam(params.owner),
    live: readParam(params.live),
    converted: readParam(params.converted),
    due: readParam(params.due),
    page: readParam(params.page),
    sort: readParam(params.sort),
    dir: readParam(params.dir),
  };
  const [board, admin] = await Promise.all([getLeadBoard(filters), getCurrentAdmin()]);
  const salesOnly = isSalesOnly(admin.permissions);
  const { overview } = board;
  const filtered = Boolean(
    filters.q ||
      filters.joined ||
      filters.pipeline ||
      filters.band ||
      filters.intent ||
      filters.joinedAs ||
      filters.cohort ||
      filters.plan ||
      filters.whatsapp ||
      filters.owner ||
      filters.live ||
      filters.converted ||
      filters.due
  );

  return (
    <PageFrame>
      <PageHeader
        eyebrow="People"
        title="User & lead intelligence"
        subtitle="Who is new, who started real work, and who to message next. Shop actions are shared by everyone on that shop. There is no in-app page-view log."
        actions={
          <>
            <Link
              href="/leads/inquiries"
              className="inline-flex h-9 items-center rounded-md border border-ink-300 bg-white px-3 text-sm text-ink-700 hover:bg-ink-50"
            >
              Website inquiries
            </Link>
            <Link
              href="/leads/discover"
              className="inline-flex h-9 items-center rounded-md border border-ink-300 bg-white px-3 text-sm text-ink-700 hover:bg-ink-50"
            >
              Discover jewellery shops
            </Link>
          </>
        }
      />

      {overview.truncated ? (
        <p className="text-xs text-amber-800">
          Showing the first 5,000 memberships. Older rows are not in this view.
        </p>
      ) : null}

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Metric label="Shops" value={formatNumber(overview.shops)} scope="Unique shops linked to people in this view" href={salesOnly ? undefined : '/shops'} />
        <Metric
          label="Call back"
          value={formatNumber(overview.callback)}
          scope="Asked to be called again"
          href="/leads?pipeline=callback"
          tone={overview.callback > 0 ? 'attention' : 'default'}
        />
        <Metric
          label="Contacted"
          value={formatNumber(overview.contacted)}
          scope="Marked contacted in the pipeline"
          href="/leads?pipeline=contacted"
        />
        <Metric
          label="No answer"
          value={formatNumber(overview.noAnswer)}
          scope="Last outreach got no answer"
          href="/leads?pipeline=no_answer"
          tone={overview.noAnswer > 0 ? 'attention' : 'default'}
        />
        <Metric label="New today" value={formatNumber(overview.newToday)} scope="Accounts created since midnight IST" href="/leads?joined=today" />
        <Metric label="New, 7 days" value={formatNumber(overview.new7d)} scope="Accounts created in the last 7 days" href="/leads?joined=7d" />
        <Metric label="New, 30 days" value={formatNumber(overview.new30d)} scope="Accounts created in the last 30 days" href="/leads?joined=30d" />
        <Metric label="Active" value={formatNumber(overview.active)} scope="Signed in, or the shop moved, in 7 days" href="/leads?live=active" />
        <Metric label="Returning" value={formatNumber(overview.returning)} scope="Signed in on a later IST day than signup" href="/leads?live=returning" />
        <Metric label="WhatsApp connected" value={formatNumber(overview.whatsappConnected)} scope="At least one shop WhatsApp is connected" href="/leads?whatsapp=connected" />
        <Metric
          label="High-intent leads"
          value={formatNumber(overview.highIntent)}
          scope="Score 30+ from real actions, not yet converted"
          href="/leads?intent=high"
          tone={overview.highIntent > 0 ? 'attention' : 'default'}
        />
        <Metric label="Converted" value={formatNumber(overview.converted)} scope="An invoice, or an active Professional or Business plan" href="/leads?converted=yes" />
      </section>

      <section className="grid gap-3 lg:grid-cols-2">
        <Queue
          title="Follow-up due"
          hint="Scheduled time has passed, and the lead is not lost."
          href="/leads?due=1"
          rows={board.followUps}
          empty="No follow-ups are due."
        />
        <Queue
          title="High intent, not contacted"
          hint="They did meaningful shop work and nobody has marked them contacted."
          href="/leads?intent=high"
          rows={board.highIntentQueue}
          empty="No unreviewed high-intent shops right now."
        />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Find someone</CardTitle>
          <p className="text-xs text-ink-500">
            Campaign source is not stored. Source here means how they joined a shop. Metrics above count people. The list is one row per person per shop
            {overview.shopLess ? `, including ${overview.shopLess} without a shop` : ''}.
          </p>
        </CardHeader>
        <CardContent>
          <LeadFilters filters={filters} owners={board.owners} />
        </CardContent>
      </Card>

      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold text-ink-800">
          {filtered ? 'Matching people' : 'All people'}
        </h2>
        <p className="text-xs text-ink-500">
          {formatNumber(board.filteredPeople)} people · {formatNumber(board.total)} rows
        </p>
      </div>

      {board.rows.length === 0 ? (
        <Card>
          <EmptyState
            title="No people match these filters"
            description="Try clearing filters or searching by name, email, or phone."
            action={
              <Link href="/leads" className="text-sm font-medium text-gold-700 hover:underline">
                Clear filters
              </Link>
            }
          />
        </Card>
      ) : (
        <>
          <LeadsBoard
            rows={board.rows}
            columns={TABLE_COLUMNS.map((column) => ({
              ...column,
              href: sortHref(filters, column.key),
              active: filters.sort === column.key,
              dir: filters.dir === 'asc' ? 'asc' : 'desc',
            }))}
          />

          <PaginationBar
            page={board.page}
            pageSize={board.pageSize}
            total={board.total}
            noun="leads"
            hrefForPage={(nextPage) => queryHref(filters, nextPage)}
          />
        </>
      )}
    </PageFrame>
  );
}

function Queue({
  title,
  hint,
  href,
  rows,
  empty,
}: {
  title: string;
  hint: string;
  href: string;
  rows: LeadRow[];
  empty: string;
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle>{title}</CardTitle>
          <Link href={href} className="text-xs text-gold-700 hover:underline">
            View list
          </Link>
        </div>
        <p className="text-xs text-ink-500">{hint}</p>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-ink-500">{empty}</p>
        ) : (
          <ul className="divide-y divide-ink-50">
            {rows.map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <Link href={`/leads/${row.id}`} className="text-sm font-medium text-ink-900 hover:text-gold-700">
                    {displayName(row)}
                  </Link>
                  <p className="truncate text-xs text-ink-500">
                    {row.shopName || 'No shop'} · {row.reasons[0]?.text || row.next.label}
                  </p>
                </div>
                <Badge variant={PIPELINE_VARIANT[row.pipeline]}>{PIPELINE_LABEL[row.pipeline]}</Badge>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
