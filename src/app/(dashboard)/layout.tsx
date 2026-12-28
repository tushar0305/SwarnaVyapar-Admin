import { getCurrentAdmin } from '@/services/admin-auth.service';
import { isSalesOnly } from '@/lib/admin-access';
import { AdminShell } from './_components/admin-shell';

// Auth reads cookies via getCurrentAdmin — never statically prerender.
export const dynamic = 'force-dynamic';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const admin = await getCurrentAdmin();

  return (
    <AdminShell adminName={admin.name || admin.email} salesOnly={isSalesOnly(admin.permissions)}>
      {children}
    </AdminShell>
  );
}
