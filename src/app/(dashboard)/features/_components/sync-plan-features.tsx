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
          toast.success(
            result.data?.inserted
              ? `Added ${result.data.inserted} plan feature keys`
              : 'Plan feature keys are already present'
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
