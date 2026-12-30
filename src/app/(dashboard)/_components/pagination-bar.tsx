import Link from 'next/link';
import { pageCount, pageWindow } from '@/lib/pagination';

export function PaginationBar({
  page,
  pageSize,
  total,
  hrefForPage,
  noun = 'rows',
}: {
  page: number;
  pageSize: number;
  total: number;
  hrefForPage: (page: number) => string;
  noun?: string;
}) {
  if (total <= 0) return null;

  const pages = pageCount(total, pageSize);
  const { from, to } = pageWindow(page, pageSize, total);

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-ink-600">
        Showing {from}–{to} of {total} {noun}
        {pages > 1 ? ` · Page ${page} of ${pages}` : ''}
      </p>
      {pages > 1 ? (
        <div className="flex gap-2">
          {page > 1 ? (
            <Link
              href={hrefForPage(page - 1)}
              className="rounded-md border border-ink-200 bg-white px-3 py-2 text-sm hover:bg-ink-50"
            >
              Previous
            </Link>
          ) : (
            <span className="rounded-md border border-ink-100 px-3 py-2 text-sm text-ink-400">
              Previous
            </span>
          )}
          {page < pages ? (
            <Link
              href={hrefForPage(page + 1)}
              className="rounded-md border border-ink-200 bg-white px-3 py-2 text-sm hover:bg-ink-50"
            >
              Next
            </Link>
          ) : (
            <span className="rounded-md border border-ink-100 px-3 py-2 text-sm text-ink-400">
              Next
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
}
