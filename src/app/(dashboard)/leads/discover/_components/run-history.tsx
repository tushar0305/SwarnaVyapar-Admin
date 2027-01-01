import { formatDateTime } from '@/lib/utils';
import type { DiscoveryRunRow } from '@/services/lead-discovery.service';
import { SortHeader } from '../../../_components/sort-header';
import type { SortDir } from '@/lib/table-sort';

export function RunHistory({
  runs,
  sort,
  dir,
  hrefs,
}: {
  runs: DiscoveryRunRow[];
  sort?: string;
  dir?: SortDir;
  hrefs?: Partial<Record<'when' | 'where' | 'credits' | 'saved' | 'efficiency', string>>;
}) {
  if (!runs.length) {
    return (
      <p className="text-xs text-ink-400">No discovery runs yet. Cost-per-lead appears after the first run.</p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-xs">
        <thead>
          <tr className="border-b border-ink-100 text-[10px] uppercase tracking-wide text-ink-400">
            <SortHeader
              label="When"
              href={hrefs?.when}
              active={sort === 'when'}
              dir={dir}
              className="px-2 py-2 text-[10px]"
            />
            <SortHeader
              label="Where"
              href={hrefs?.where}
              active={sort === 'where'}
              dir={dir}
              className="px-2 py-2 text-[10px]"
            />
            <SortHeader
              label="Credits"
              href={hrefs?.credits}
              active={sort === 'credits'}
              dir={dir}
              className="px-2 py-2 text-[10px]"
            />
            <SortHeader
              label="Saved"
              href={hrefs?.saved}
              active={sort === 'saved'}
              dir={dir}
              className="px-2 py-2 text-[10px]"
            />
            <SortHeader
              label="Shops / credit"
              href={hrefs?.efficiency}
              active={sort === 'efficiency'}
              dir={dir}
              className="px-2 py-2 text-[10px]"
            />
          </tr>
        </thead>
        <tbody>
          {runs.map((run) => {
            const per =
              run.billed > 0 ? Math.round((run.upserted / run.billed) * 10) / 10 : null;
            return (
              <tr key={run.id} className="border-b border-ink-50 text-ink-700">
                <td className="px-2 py-2">{formatDateTime(run.created_at)}</td>
                <td className="px-2 py-2">
                  {run.city}
                  {run.neighbourhood ? ` · ${run.neighbourhood}` : ''}
                  <div className="text-ink-400">{(run.keywords || []).join(', ')}</div>
                </td>
                <td className="px-2 py-2">
                  {run.billed} billed
                  {run.cached ? ` · ${run.cached} cached` : ''}
                </td>
                <td className="px-2 py-2">{run.upserted}</td>
                <td className="px-2 py-2">{per != null ? per : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
