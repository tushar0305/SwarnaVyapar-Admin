export const TABLE_PAGE_SIZE = 25;

export function parsePage(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const page = Number(raw);
  if (!Number.isFinite(page) || page < 1) return 1;
  return Math.floor(page);
}

export function pageCount(total: number, pageSize: number): number {
  if (total <= 0) return 1;
  return Math.max(1, Math.ceil(total / pageSize));
}

export function clampPage(page: number, total: number, pageSize: number): number {
  return Math.min(Math.max(1, page), pageCount(total, pageSize));
}

export function pageOffset(page: number, pageSize: number): number {
  return (Math.max(1, page) - 1) * pageSize;
}

export function slicePage<T>(rows: T[], page: number, pageSize: number): T[] {
  const safePage = clampPage(page, rows.length, pageSize);
  const start = pageOffset(safePage, pageSize);
  return rows.slice(start, start + pageSize);
}

export function paginationHref(
  pathname: string,
  params: Record<string, string | undefined | null>,
  page: number,
  pageKey = 'page'
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (!value || key === pageKey) continue;
    query.set(key, value);
  }
  if (page > 1) query.set(pageKey, String(page));
  const qs = query.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

export function pageWindow(page: number, pageSize: number, total: number) {
  if (total <= 0) return { from: 0, to: 0 };
  const from = pageOffset(page, pageSize) + 1;
  const to = Math.min(page * pageSize, total);
  return { from, to };
}

export async function loadClampedPage<T>(
  requestedPage: number,
  pageSize: number,
  fetchPage: (offset: number, limit: number) => Promise<{ rows: T[]; total: number }>
): Promise<{ rows: T[]; total: number; page: number }> {
  const first = await fetchPage(pageOffset(requestedPage, pageSize), pageSize);
  const page = clampPage(requestedPage, first.total, pageSize);
  if (page === requestedPage) {
    return { rows: first.rows, total: first.total, page };
  }
  const clamped = await fetchPage(pageOffset(page, pageSize), pageSize);
  return { rows: clamped.rows, total: clamped.total, page };
}
