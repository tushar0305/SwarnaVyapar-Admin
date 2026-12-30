'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { syncPlanFeatureFlags } from '@/services/feature-flags.service';

export function SyncPlanFeatures() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  return (
    <Button
      type="button"
      variant="outline"
      disabled={loading}
      onClick={async () => {
        setLoading(true);
        const result = await syncPlanFeatureFlags();
        setLoading(false);
        if (result.success) {
          const inserted = result.data?.inserted || 0;
          const updated = result.data?.updated || 0;
          toast.success(
            inserted || updated
              ? `Updated plan features: ${inserted} added, ${updated} renamed`
              : 'Plan feature keys already match the product'
          );
          router.refresh();
        } else {
          toast.error(result.error || 'Could not sync plan features');
        }
      }}
    >
      {loading ? 'Syncing…' : 'Sync plan features'}
    </Button>
  );
}
