'use client';

import { createContext, useContext, type ReactNode } from 'react';
import Link from 'next/link';

const SalesOnlyContext = createContext(false);

export function AdminAccessProvider({
  salesOnly,
  children,
}: {
  salesOnly: boolean;
  children: ReactNode;
}) {
  return <SalesOnlyContext.Provider value={salesOnly}>{children}</SalesOnlyContext.Provider>;
}

/** Link to a shop workspace. Sales-only accounts see the label as plain text. */
export function ShopLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  const salesOnly = useContext(SalesOnlyContext);
  if (salesOnly) return <span className="text-sm text-ink-900">{children}</span>;
  return (
    <Link href={href} prefetch={false} className={className}>
      {children}
    </Link>
  );
}
