'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import {
  JOIN_LABEL,
  PIPELINE_LABEL,
  PIPELINE_STATUSES,
  planLabel,
  toDatetimeLocalIst,
  type LeadSortKey,
  type PipelineStatus,
  type StoredPipelineStatus,
} from '@/lib/lead-score';
import { formatDate, formatDateTime, getRelativeTime } from '@/lib/utils';
import { saveLead } from '@/services/lead-intelligence.service';
import type { LeadRow } from '@/services/lead-intelligence.service';
import { ShopLink } from '../../_components/admin-access-context';
import { SortHeader } from '../../_components/sort-header';
import type { SortDir } from '@/lib/table-sort';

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

type Draft = {
  status: PipelineStatus;
  owner: string;
  followUp: string;
  note: string;
};

type Column = {
  key: LeadSortKey;
  label: string;
  className?: string;
  href: string;
  active: boolean;
  dir: SortDir;
};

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

function draftFromRow(row: LeadRow): Draft {
  return {
    status: row.pipeline,
    owner: row.ownerName || '',
    followUp: toDatetimeLocalIst(row.followUpAt),
    note: row.latestNote || '',
  };
}

function isDirty(row: LeadRow, draft: Draft | undefined, baseline: Draft) {
  if (!draft || !row.shopId) return false;
  return (
    draft.status !== baseline.status ||
    draft.owner.trim() !== baseline.owner.trim() ||
    draft.followUp !== baseline.followUp ||
    draft.note.trim() !== baseline.note.trim()
  );
}

function LeadEditFields({
  row,
  draft,
  onChange,
}: {
  row: LeadRow;
  draft: Draft;
  onChange: (next: Draft) => void;
}) {
  if (!row.shopId) {
    return (
      <>
        <Badge variant={PIPELINE_VARIANT[row.pipeline]}>{PIPELINE_LABEL[row.pipeline]}</Badge>
        <p className="mt-2 text-xs text-ink-400">{row.latestNote || 'Notes start once they belong to a shop.'}</p>
      </>
    );
  }

  return (
    <div className="space-y-2">
      <select
        aria-label={`Status for ${displayName(row)}`}
        value={draft.status}
        onChange={(event) => onChange({ ...draft, status: event.target.value as PipelineStatus })}
        className="h-8 w-full min-w-[8.5rem] rounded-md border border-ink-300 bg-white px-2 text-xs text-ink-900"
      >
        {draft.status === 'unreviewed' ? <option value="unreviewed">Unreviewed</option> : null}
        {PIPELINE_STATUSES.map((status) => (
          <option key={status} value={status}>
            {PIPELINE_LABEL[status]}
          </option>
        ))}
      </select>
      <input
        aria-label={`Assigned owner for ${displayName(row)}`}
        value={draft.owner}
        onChange={(event) => onChange({ ...draft, owner: event.target.value })}
        maxLength={80}
        placeholder="Assigned person"
        className="h-8 w-full rounded-md border border-ink-300 bg-white px-2 text-xs text-ink-900"
      />
      <input
        aria-label={`Follow-up for ${displayName(row)}`}
        type="datetime-local"
        value={draft.followUp}
        onChange={(event) => onChange({ ...draft, followUp: event.target.value })}
        className="h-8 w-full rounded-md border border-ink-300 bg-white px-2 text-xs text-ink-900"
      />
      <textarea
        aria-label={`Note for ${displayName(row)}`}
        value={draft.note}
        onChange={(event) => onChange({ ...draft, note: event.target.value })}
        maxLength={2000}
        rows={2}
        placeholder="Add a note"
        className="w-full rounded-md border border-ink-300 bg-white px-2 py-1.5 text-xs text-ink-900"
      />
    </div>
  );
}

export function LeadsBoard({ rows, columns }: { rows: LeadRow[]; columns: Column[] }) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(rows.map((row) => [row.id, draftFromRow(row)]))
  );
  const [baselines, setBaselines] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(rows.map((row) => [row.id, draftFromRow(row)]))
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const next = Object.fromEntries(rows.map((row) => [row.id, draftFromRow(row)]));
    setDrafts(next);
    setBaselines(next);
  }, [rows]);

  const dirtyRows = useMemo(
    () => rows.filter((row) => isDirty(row, drafts[row.id], baselines[row.id] || draftFromRow(row))),
    [rows, drafts, baselines]
  );

  function updateDraft(id: string, next: Draft) {
    setDrafts((current) => ({ ...current, [id]: next }));
  }

  function discard() {
    setDrafts(baselines);
  }

  async function saveAll() {
    const closing = dirtyRows.filter((row) => {
      const status = drafts[row.id]?.status;
      return (status === 'lost' || status === 'not_interested') && status !== row.pipeline;
    });
    if (
      closing.length > 0 &&
      !window.confirm(
        closing.length === 1
          ? `Mark ${displayName(closing[0])} as ${PIPELINE_LABEL[drafts[closing[0].id].status]}?`
          : `Mark ${closing.length} leads as lost or not interested?`
      )
    ) {
      return;
    }

    setSaving(true);
    let saved = 0;
    const nextBaselines = { ...baselines };
    try {
      for (const row of dirtyRows) {
        const draft = drafts[row.id];
        if (!row.shopId || !draft) continue;
        const status: StoredPipelineStatus = draft.status === 'unreviewed' ? 'new' : draft.status;
        const baseline = baselines[row.id] || draftFromRow(row);
        const noteChanged = draft.note.trim() !== baseline.note.trim();
        await saveLead({
          userId: row.userId,
          shopId: row.shopId,
          membershipId: row.id,
          status,
          ownerName: draft.owner,
          followUpLocal: draft.followUp,
          note: noteChanged ? draft.note : '',
        });
        nextBaselines[row.id] = {
          status,
          owner: draft.owner.trim(),
          followUp: draft.followUp,
          note: noteChanged ? draft.note.trim() : baseline.note,
        };
        saved += 1;
      }
      setBaselines(nextBaselines);
      setDrafts((current) => ({ ...current, ...nextBaselines }));
      toast.success(saved === 1 ? 'Lead saved' : `${saved} leads saved`);
      router.refresh();
    } catch (error) {
      setBaselines(nextBaselines);
      toast.error(
        error instanceof Error
          ? saved > 0
            ? `${error.message}. ${saved} saved before this.`
            : error.message
          : 'Could not save the leads'
      );
      if (saved > 0) router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <ul className="space-y-2 md:hidden">
        {rows.map((row) => {
          const draft = drafts[row.id] || draftFromRow(row);
          const dirty = isDirty(row, draft, baselines[row.id] || draftFromRow(row));
          return (
            <li
              key={row.id}
              className={`rounded-lg border bg-white p-3 ${dirty ? 'border-gold-300' : 'border-ink-100'}`}
            >
              <LeadIdentity row={row} />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Badge variant={row.band === 'high' ? 'gold' : row.band === 'medium' ? 'warning' : 'secondary'}>
                  Score {row.score}
                </Badge>
                {row.converted ? <Badge variant="success">Converted</Badge> : null}
              </div>
              <p className="mt-2 text-sm text-ink-800">{row.shopName || 'No shop yet'}</p>
              <p className="text-xs text-ink-500">
                {row.phone || 'No phone'} · {JOIN_LABEL[row.joinSource]} · {planLabel(row.planId)}
              </p>
              <div className="mt-3">
                <LeadEditFields row={row} draft={draft} onChange={(next) => updateDraft(row.id, next)} />
              </div>
              <p className={`mt-2 text-xs ${row.next.tone === 'attention' ? 'text-amber-800' : 'text-ink-500'}`}>
                {row.next.label}
              </p>
            </li>
          );
        })}
      </ul>

      <Card className="hidden md:block">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b bg-ink-50">
                <tr>
                  {columns.map((column) => (
                    <SortHeader
                      key={column.key}
                      label={column.label}
                      href={column.href}
                      active={column.active}
                      dir={column.dir}
                      className={column.className}
                    />
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-50 bg-white">
                {rows.map((row) => {
                  const draft = drafts[row.id] || draftFromRow(row);
                  const dirty = isDirty(row, draft, baselines[row.id] || draftFromRow(row));
                  return (
                    <tr key={row.id} className={`align-top hover:bg-ink-50 ${dirty ? 'bg-gold-50/40' : ''}`}>
                      <td className="px-3 py-2.5">
                        <LeadIdentity row={row} />
                      </td>
                      <td className="px-3 py-2.5">
                        {row.shopId ? (
                          <ShopLink href={`/shops/${row.shopId}`} className="text-sm text-ink-900 hover:text-gold-700">
                            {row.shopName}
                          </ShopLink>
                        ) : (
                          <p className="text-sm text-ink-700">No shop yet</p>
                        )}
                        <p className="text-xs text-ink-500">
                          {row.phone || 'No phone'} · {JOIN_LABEL[row.joinSource]}
                        </p>
                        <p className="text-xs text-ink-500">
                          {planLabel(row.planId)}
                          {row.planStatus ? ` · ${row.planStatus}` : ''}
                          {row.whatsappConnected ? ' · WhatsApp on' : ''}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-sm text-ink-700">
                        {formatDate(row.accountCreatedAt)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-sm text-ink-700">
                        {row.lastActiveAt ? getRelativeTime(row.lastActiveAt) : 'Never'}
                        {row.lastActiveAt ? (
                          <p className="text-xs text-ink-500">{formatDateTime(row.lastActiveAt)}</p>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge variant={row.band === 'high' ? 'gold' : row.band === 'medium' ? 'warning' : 'secondary'}>
                          {row.score}
                        </Badge>
                        {row.converted ? <p className="mt-1 text-[11px] text-emerald-700">Converted</p> : null}
                      </td>
                      <td className="min-w-[9.5rem] px-3 py-2.5">
                        {row.shopId ? (
                          <select
                            aria-label={`Status for ${displayName(row)}`}
                            value={draft.status}
                            onChange={(event) =>
                              updateDraft(row.id, { ...draft, status: event.target.value as PipelineStatus })
                            }
                            className="h-8 w-full rounded-md border border-ink-300 bg-white px-2 text-xs text-ink-900"
                          >
                            {draft.status === 'unreviewed' ? <option value="unreviewed">Unreviewed</option> : null}
                            {PIPELINE_STATUSES.map((status) => (
                              <option key={status} value={status}>
                                {PIPELINE_LABEL[status]}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <Badge variant={PIPELINE_VARIANT[row.pipeline]}>{PIPELINE_LABEL[row.pipeline]}</Badge>
                        )}
                      </td>
                      <td className="min-w-[140px] px-3 py-2.5">
                        {row.shopId ? (
                          <input
                            aria-label={`Assigned owner for ${displayName(row)}`}
                            value={draft.owner}
                            onChange={(event) => updateDraft(row.id, { ...draft, owner: event.target.value })}
                            maxLength={80}
                            placeholder="Assigned person"
                            className="h-8 w-full rounded-md border border-ink-300 bg-white px-2 text-xs text-ink-900"
                          />
                        ) : (
                          <span className="text-xs text-ink-400">—</span>
                        )}
                      </td>
                      <td className="min-w-[180px] px-3 py-2.5">
                        {row.shopId ? (
                          <input
                            aria-label={`Follow-up for ${displayName(row)}`}
                            type="datetime-local"
                            value={draft.followUp}
                            onChange={(event) => updateDraft(row.id, { ...draft, followUp: event.target.value })}
                            className="h-8 w-full rounded-md border border-ink-300 bg-white px-2 text-xs text-ink-900"
                          />
                        ) : (
                          <span className="text-xs text-ink-400">—</span>
                        )}
                        {row.shopId ? (
                          <p className="mt-1 text-[11px] text-ink-400">IST</p>
                        ) : null}
                      </td>
                      <td className="min-w-[180px] px-3 py-2.5">
                        {row.shopId ? (
                          <textarea
                            aria-label={`Note for ${displayName(row)}`}
                            value={draft.note}
                            onChange={(event) => updateDraft(row.id, { ...draft, note: event.target.value })}
                            maxLength={2000}
                            rows={2}
                            placeholder="Add a note"
                            className="w-full rounded-md border border-ink-300 bg-white px-2 py-1.5 text-xs text-ink-900"
                          />
                        ) : (
                          <span className="text-xs text-ink-400">{row.latestNote || '—'}</span>
                        )}
                        {row.latestNoteAt && draft.note.trim() === (row.latestNote || '').trim() ? (
                          <p className="mt-1 text-[11px] text-ink-400">{getRelativeTime(row.latestNoteAt)}</p>
                        ) : null}
                      </td>
                      <td className="max-w-[220px] px-3 py-2.5 text-xs text-ink-700">
                        <p className={row.next.tone === 'attention' ? 'text-amber-800' : undefined}>{row.next.label}</p>
                        <Link href={`/leads/${row.id}`} className="mt-1 inline-block text-gold-700 hover:underline">
                          Open
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {dirtyRows.length > 0 ? (
        <div className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-ink-200 bg-white px-3 py-2 shadow-lg">
          <p className="px-2 text-sm text-ink-700">
            {dirtyRows.length === 1 ? '1 lead changed' : `${dirtyRows.length} leads changed`}
          </p>
          <button
            type="button"
            onClick={discard}
            disabled={saving}
            className="h-8 rounded-full px-3 text-sm text-ink-600 hover:bg-ink-50 disabled:opacity-50"
          >
            Discard
          </button>
          <button
            type="button"
            onClick={() => void saveAll()}
            disabled={saving}
            className="h-8 rounded-full bg-ink-900 px-4 text-sm font-medium text-white disabled:opacity-50"
          >
            {saving ? 'Saving…' : dirtyRows.length === 1 ? 'Save lead' : `Save ${dirtyRows.length} leads`}
          </button>
        </div>
      ) : null}
    </>
  );
}
