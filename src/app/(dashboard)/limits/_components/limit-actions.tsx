'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import { deleteLimitOverride } from '@/services/limit-management.service';

export function LimitActions({
  overrideId,
  shopId,
  shopName,
  limitLabel,
}: {
  overrideId: string;
  shopId: string;
  shopName: string;
  limitLabel: string;
}) {
  const router = useRouter();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleDelete = async () => {
    setLoading(true);
    const result = await deleteLimitOverride(overrideId);
    setLoading(false);

    if (result.success) {
      toast.success(`${limitLabel} is back on the plan default`);
      setShowDeleteDialog(false);
      router.refresh();
    } else {
      toast.error(result.error || 'Failed to remove override');
    }
  };

  return (
    <div className="flex items-center justify-end gap-2">
      <Button size="sm" variant="outline" asChild>
        <a href={`/limits?shopId=${shopId}`}>Edit shop</a>
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => setShowDeleteDialog(true)}
        className="text-red-600 hover:text-red-700"
      >
        Reset
      </Button>

      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset this limit</DialogTitle>
            <DialogDescription>
              Remove the {limitLabel} override for {shopName}. The shop will use
              its current plan value again.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-4">
            <Button
              variant="outline"
              onClick={() => setShowDeleteDialog(false)}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button onClick={handleDelete} disabled={loading}>
              {loading ? 'Resetting…' : 'Reset to plan'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
