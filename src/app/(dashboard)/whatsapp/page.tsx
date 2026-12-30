import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatDateTime } from '@/lib/utils';
import { PageHeader } from '../_components/page-header';
import {
  getRecentWhatsAppSends,
  getWhatsAppStatus,
  listSendableWhatsAppTemplates,
  listWhatsAppShops,
} from '@/services/whatsapp-outreach.service';
import { WhatsAppConnection } from './_components/whatsapp-connection';
import { WhatsAppComposer } from './_components/whatsapp-composer';

export default async function WhatsAppPage({
  searchParams,
}: {
  searchParams: Promise<{ shopId?: string }>;
}) {
  const params = await searchParams;
  const shopId = params.shopId?.trim() || undefined;

  const [status, shops, catalog] = await Promise.all([
    getWhatsAppStatus(),
    listWhatsAppShops(),
    listSendableWhatsAppTemplates(),
  ]);
  const selectedShop = shopId ? shops.find((shop) => shop.id === shopId) || null : null;
  const sends = await getRecentWhatsAppSends(10, selectedShop?.id);
  const defaultMode = catalog.templates.length > 0 ? 'template' : 'session';

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Product"
        title="WhatsApp"
        subtitle="Search a shop, send an approved template or a 24-hour free-text reply, then check the last 10 sends. Meta accepted is not delivery."
      />

      <Card>
        <CardHeader>
          <CardTitle>Connection</CardTitle>
        </CardHeader>
        <CardContent>
          <WhatsAppConnection initial={status} />
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Send to a shop</CardTitle>
            <p className="text-xs text-ink-500">
              Cold outreach needs an approved Utility template. Free text works only if the shop
              messaged this number in the last 24 hours.
            </p>
          </CardHeader>
          <CardContent>
            {status.connected ? (
              <WhatsAppComposer
                shops={shops}
                defaultShopId={selectedShop?.id}
                defaultMode={defaultMode}
                initialTemplates={catalog.templates}
                syncShopQuery
              />
            ) : (
              <p className="text-sm text-ink-500">
                Connect the Cloud API first. Cold outreach needs an APPROVED Meta template.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <CardTitle>Recent sends</CardTitle>
              <p className="mt-1 text-xs text-ink-500">
                Last 10 {selectedShop ? `for ${selectedShop.name}` : 'admin messages'}. Accepted by
                Meta means the API took the message. It does not mean the shop’s phone received it.
              </p>
            </div>
            {selectedShop ? (
              <Link href="/whatsapp" className="text-sm text-ink-600 hover:underline">
                All shops
              </Link>
            ) : null}
          </CardHeader>
          <CardContent>
            {sends.length === 0 ? (
              <p className="text-sm text-ink-500">
                {selectedShop
                  ? 'No WhatsApp messages for this shop yet.'
                  : 'No admin WhatsApp messages yet.'}
              </p>
            ) : (
              <div className="space-y-2">
                {sends.map((row) => (
                  <div key={row.id} className="rounded-lg bg-ink-50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {row.shopId ? (
                        <Link
                          href={`/shops/${row.shopId}`}
                          className="text-sm font-medium text-ink-900 hover:underline"
                        >
                          {row.shopName}
                        </Link>
                      ) : (
                        <p className="text-sm font-medium text-ink-900">{row.shopName}</p>
                      )}
                      <Badge variant={row.status === 'sent' ? 'warning' : 'destructive'}>
                        {row.status === 'sent' ? 'Accepted by Meta' : 'Failed'}
                      </Badge>
                    </div>
                    <p className="mt-1 line-clamp-3 text-sm text-ink-600">{row.body}</p>
                    <p className="mt-1 text-xs text-ink-500">
                      {row.phone} · {row.channel === 'template' ? 'Template' : 'Free text'}
                      {row.templateName ? ` · ${row.templateName}` : ''} ·{' '}
                      {formatDateTime(row.createdAt)}
                    </p>
                    {row.error ? <p className="mt-1 text-xs text-red-700">{row.error}</p> : null}
                    {row.shopId ? (
                      <Link
                        href={`/whatsapp?shopId=${row.shopId}`}
                        className="mt-2 inline-block text-xs font-medium text-gold-700 hover:underline"
                      >
                        Message this shop
                      </Link>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
