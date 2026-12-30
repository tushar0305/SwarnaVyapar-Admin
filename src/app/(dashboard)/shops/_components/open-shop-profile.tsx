'use client';

import { useState } from 'react';
import { ArrowUpRight, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { createShopSupportSession } from '@/services/shop-support-session.service';

const SUPPORT_WINDOW = 'sv-shop-support';

export function OpenShopProfile({
  shopId,
  shopName,
}: {
  shopId: string;
  shopName: string;
}) {
  const [opening, setOpening] = useState(false);

  async function openProfile() {
    const popup = window.open('', SUPPORT_WINDOW);
    if (!popup) {
      toast.error('Allow pop-ups to open the shop profile');
      return;
    }

    setOpening(true);
    try {
      popup.document.title = 'Opening shop profile';
      popup.document.body.textContent = `Opening ${shopName}…`;
    } catch {
      // The placeholder page is optional. The support link still opens next.
    }

    try {
      const result = await createShopSupportSession(shopId);
      if (!result.success) {
        popup.close();
        toast.error(result.error);
        return;
      }
      popup.location.replace(result.data.url);
    } catch {
      popup.close();
      toast.error('Could not open the shop profile');
    } finally {
      setOpening(false);
    }
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-8"
      onClick={() => void openProfile()}
      disabled={opening}
      aria-label={`Open ${shopName} profile`}
      title="Open shop profile"
    >
      {opening ? <Loader2 className="size-4 animate-spin" /> : <ArrowUpRight className="size-4" />}
    </Button>
  );
}
