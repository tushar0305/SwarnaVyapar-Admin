'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  cancelSubscription,
  reactivateSubscription,
} from '@/services/subscription-management.service';

export function SubscriptionActions({
  id,
  status,
  shopId,
  periodEnded,
}: {
  id: string;
  status: string;
  shopId?: string | null;
  periodEnded?: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const canceled = status === 'canceled' || status === 'cancelled';

  async function run(action: 'cancel' | 'reactivate') {
    const periodNote =
      action === 'reactivate' && periodEnded
        ? ' The period end is already past, so shop access stays off until you set a new date on the shop.'
        : '';
    const confirmed = window.confirm(
      action === 'cancel'
        ? 'Cancel this subscription in the admin database? Razorpay is not updated.'
        : `Mark this subscription active in the admin database? Razorpay is not updated.${periodNote}`
    );
    if (!confirmed) return;

    setLoading(true);
    try {
      if (action === 'cancel') {
        await cancelSubscription(id, 'Cancelled from the subscriptions page');
        toast.success('Subscription cancelled in admin. Razorpay was not updated.');
      } else {
        await reactivateSubscription(id);
        toast.success('Subscription set active in admin. Razorpay was not updated.');
      }
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update the subscription');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {shopId ? (
        <>
          <Button type="button" size="sm" variant="outline" asChild>
            <Link href={`/shops/${shopId}`}>Change plan</Link>
          </Button>
          <Button type="button" size="sm" variant="outline" asChild>
            <Link href={`/billing?shopId=${shopId}`}>Billing</Link>
          </Button>
        </>
      ) : null}
      {canceled ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={loading}
          onClick={() => run('reactivate')}
        >
          Reactivate
        </Button>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={loading}
          onClick={() => run('cancel')}
        >
          Cancel
        </Button>
      )}
    </div>
  );
}
