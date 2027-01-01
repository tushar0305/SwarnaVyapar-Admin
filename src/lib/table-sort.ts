export type SortDir = 'asc' | 'desc';

export function parseDir(value: string | string[] | undefined, fallback: SortDir = 'desc'): SortDir {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === 'asc' || raw === 'desc' ? raw : fallback;
}

export function parseSortKey<T extends string>(
  value: string | string[] | undefined,
  allowed: readonly T[],
  fallback: T
): T {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
}

export function nextSortState(
  currentSort: string | undefined,
  currentDir: SortDir | undefined,
  key: string,
  defaultDir: SortDir
): { sort: string; dir: SortDir } {
  if (currentSort === key) {
    return { sort: key, dir: currentDir === 'asc' ? 'desc' : 'asc' };
  }
  return { sort: key, dir: defaultDir };
}

export function compareSortValues(a: unknown, b: unknown, dir: SortDir): number {
  const mul = dir === 'asc' ? 1 : -1;
  const aMissing = a == null || a === '';
  const bMissing = b == null || b === '';
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;
  if (typeof a === 'number' && typeof b === 'number') return (a - b) * mul;
  if (typeof a === 'boolean' && typeof b === 'boolean') return (Number(a) - Number(b)) * mul;
  return (
    String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }) * mul
  );
}

export function sortRows<T>(rows: T[], getValue: (row: T) => unknown, dir: SortDir): T[] {
  return [...rows].sort((left, right) => compareSortValues(getValue(left), getValue(right), dir));
}

export function sortHref(
  pathname: string,
  params: Record<string, string | undefined | null>,
  key: string,
  currentSort: string | undefined,
  currentDir: SortDir | undefined,
  defaultDir: SortDir,
  keys: { sort?: string; dir?: string; page?: string } = {}
): string {
  const sortKey = keys.sort ?? 'sort';
  const dirKey = keys.dir ?? 'dir';
  const pageKey = keys.page ?? 'page';
  const next = nextSortState(currentSort, currentDir, key, defaultDir);
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (!value || name === sortKey || name === dirKey || name === pageKey) continue;
    query.set(name, value);
  }
  query.set(sortKey, next.sort);
  query.set(dirKey, next.dir);
  const qs = query.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}
