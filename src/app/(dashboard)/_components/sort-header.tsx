import Link from 'next/link';
import { cn } from '@/lib/utils';
import type { SortDir } from '@/lib/table-sort';

export function SortHeader({
  label,
  href,
  active,
  dir,
  align = 'left',
  className,
  onClick,
}: {
  label: string;
  href?: string;
  active?: boolean;
  dir?: SortDir;
  align?: 'left' | 'right';
  className?: string;
  onClick?: () => void;
}) {
  const marker = active ? (dir === 'asc' ? ' ↑' : ' ↓') : ' ↕';
  const content = (
    <>
      {label}
      <span aria-hidden>{marker}</span>
    </>
  );
  const classes = cn(
    'inline-flex items-center gap-0.5 hover:text-ink-800',
    align === 'right' && 'justify-end',
    active && 'text-ink-800'
  );

  return (
    <th
      className={cn(
        'whitespace-nowrap px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-ink-500',
        align === 'right' ? 'text-right' : 'text-left',
        className
      )}
    >
      {onClick ? (
        <button type="button" onClick={onClick} className={classes}>
          {content}
        </button>
      ) : href ? (
        <Link href={href} className={classes}>
          {content}
        </Link>
      ) : (
        label
      )}
    </th>
  );
}
