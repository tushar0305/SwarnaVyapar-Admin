import { ArrowUpRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

const SUPPORT_WINDOW = 'sv-shop-support';

export function OpenShopProfile({
  shopId,
  shopName,
}: {
  shopId: string;
  shopName: string;
}) {
  return (
    <Button variant="ghost" size="icon" className="size-8" asChild>
      <a
        href={`/shops/open-profile?shopId=${encodeURIComponent(shopId)}`}
        target={SUPPORT_WINDOW}
        aria-label={`Open ${shopName} profile`}
        title="Open shop profile"
      >
        <ArrowUpRight className="size-4" />
      </a>
    </Button>
  );
}
