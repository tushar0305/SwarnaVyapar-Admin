import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { getAllSupportTickets, type SupportTicketRow } from '@/services/communication.service';
import { formatDateTime, formatNumber, getRelativeTime } from '@/lib/utils';
import { isUuid } from '@/lib/admin-ids';
import {
  TICKET_PRIORITIES,
  TICKET_QUEUE_LABEL,
  isTicketPriority,
  isTicketQueue,
  isWorkingTicketStatus,
  shopFromTicket,
  ticketCategoryLabel,
  ticketPriorityLabel,
  ticketPriorityVariant,
  ticketStatusLabel,
  ticketStatusVariant,
  type TicketPriority,
  type TicketQueue,
} from '@/lib/support-tickets';
import { BroadcastMessageDialog } from './_components/broadcast-message';
import { CreateTicketDialog } from './_components/create-ticket';
import { TicketStatusControl } from './_components/ticket-status-control';
import { EmptyState } from '../_components/empty-state';
import { Metric } from '../_components/metric';
import { PageFrame } from '../_components/page-frame';
import { PageHeader } from '../_components/page-header';
import { SectionPanel } from '../_components/section-panel';

export const dynamic = 'force-dynamic';

const QUEUE_CHIPS: TicketQueue[] = [
  'working',
  'open',
  'in_progress',
  'resolved',
  'closed',
  'all',
];

function readParam(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  const trimmed = raw?.trim();
  return trimmed || undefined;
}

function communicationsHref(filters: {
  status?: string;
  priority?: string;
  shopId?: string;
}) {
  const params = new URLSearchParams();
  if (filters.status && filters.status !== 'working') params.set('status', filters.status);
  if (filters.priority) params.set('priority', filters.priority);
  if (filters.shopId) params.set('shopId', filters.shopId);
  const query = params.toString();
  return query ? `/communications?${query}` : '/communications';
}

function chipClass(active: boolean) {
  return active
    ? 'inline-flex h-8 items-center rounded-full bg-ink-900 px-3 text-xs font-medium text-white'
    : 'inline-flex h-8 items-center rounded-full border border-ink-200 bg-white px-3 text-xs font-medium text-ink-700 hover:border-gold-400';
}

function TicketCard({ ticket }: { ticket: SupportTicketRow }) {
  const shop = shopFromTicket(ticket.shop);
  const shopId = shop.id || ticket.shop_id;
  const category = ticketCategoryLabel(ticket.category);

  return (
    <article
      id={`ticket-${ticket.id}`}
      className="flex flex-col gap-3 rounded-lg border border-ink-100 p-4 sm:flex-row sm:items-start sm:justify-between"
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-medium text-ink-900">{ticket.subject}</h3>
          <Badge variant={ticketPriorityVariant(ticket.priority)}>
            {ticketPriorityLabel(ticket.priority)}
          </Badge>
          <Badge variant={ticketStatusVariant(ticket.status)}>
            {ticketStatusLabel(ticket.status)}
          </Badge>
          {category ? <Badge variant="outline">{category}</Badge> : null}
        </div>
        <p className="mt-1 text-sm text-ink-600">
          {shopId ? (
            <Link href={`/shops/${shopId}`} className="font-medium text-ink-800 hover:text-gold-700">
              {shop.name}
            </Link>
          ) : (
            shop.name
          )}
          {shop.phone ? ` · ${shop.phone}` : ''}
          {' · '}
          {getRelativeTime(ticket.created_at)}
        </p>
        {ticket.description ? (
          <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm text-ink-600">
            {ticket.description}
          </p>
        ) : null}
        {ticket.resolution ? (
          <p className="mt-2 text-sm text-emerald-700">Reply: {ticket.resolution}</p>
        ) : null}
        <p className="mt-2 text-xs text-ink-500">
          Opened {formatDateTime(ticket.created_at)}
          {ticket.updated_at && ticket.updated_at !== ticket.created_at
            ? ` · Updated ${formatDateTime(ticket.updated_at)}`
            : ''}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {shopId ? (
            <>
              <Link
                href={`/shops/${shopId}`}
                className="inline-flex h-8 items-center rounded-md border border-ink-200 px-2.5 text-xs font-medium text-ink-700 hover:border-gold-400"
              >
                Open shop
              </Link>
              <Link
                href={`/whatsapp?shopId=${shopId}`}
                className="inline-flex h-8 items-center rounded-md border border-ink-200 px-2.5 text-xs font-medium text-ink-700 hover:border-gold-400"
              >
                WhatsApp shop
              </Link>
              <Link
                href={communicationsHref({ shopId, status: 'all' })}
                className="inline-flex h-8 items-center rounded-md border border-ink-200 px-2.5 text-xs font-medium text-ink-700 hover:border-gold-400"
              >
                Shop tickets
              </Link>
            </>
          ) : null}
        </div>
      </div>
      <TicketStatusControl
        ticketId={ticket.id}
        status={ticket.status}
        resolution={ticket.resolution}
      />
    </article>
  );
}

export default async function CommunicationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const requestedQueue = readParam(params.status);
  const queue: TicketQueue = isTicketQueue(requestedQueue) ? requestedQueue : 'working';
  const priorityParam = readParam(params.priority);
  const priority: TicketPriority | undefined = isTicketPriority(priorityParam)
    ? priorityParam
    : undefined;
  const shopIdParam = readParam(params.shopId);
  const shopId = shopIdParam && isUuid(shopIdParam) ? shopIdParam : undefined;

  const listFilters =
    queue === 'working' || queue === 'all'
      ? { queue, priority, shopId }
      : { status: queue, priority, shopId };

  const [allTickets, tickets] = await Promise.all([
    getAllSupportTickets(),
    getAllSupportTickets(listFilters),
  ]);

  const workingTickets = allTickets.filter((ticket) => isWorkingTicketStatus(ticket.status));
  const openCount = workingTickets.filter((ticket) => ticket.status === 'open').length;
  const inProgressCount = workingTickets.filter((ticket) => ticket.status === 'in_progress').length;
  const urgentWaiting = workingTickets.filter((ticket) => ticket.priority === 'urgent').length;
  const closedCount = allTickets.filter(
    (ticket) => ticket.status === 'resolved' || ticket.status === 'closed'
  ).length;

  const shopTicket = shopId
    ? tickets[0] || allTickets.find((ticket) => ticket.shop_id === shopId)
    : undefined;
  const shopName = shopTicket ? shopFromTicket(shopTicket.shop).name : shopId ? 'Selected shop' : null;

  return (
    <PageFrame>
      <PageHeader
        eyebrow="Product"
        title="Communications"
        subtitle="Work the support queue, reply from the shop profile or WhatsApp, then mark the ticket done."
        actions={
          <>
            <CreateTicketDialog shopId={shopId} shopName={shopName || undefined} />
            <BroadcastMessageDialog />
          </>
        }
      />

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Metric
          label="Needs action"
          value={formatNumber(workingTickets.length)}
          scope="Open and in progress"
          href={communicationsHref({ status: 'working' })}
          tone={workingTickets.length > 0 ? 'attention' : 'default'}
        />
        <Metric
          label="Open"
          value={formatNumber(openCount)}
          scope="Waiting for a first reply"
          href={communicationsHref({ status: 'open' })}
          tone={openCount > 0 ? 'attention' : 'default'}
        />
        <Metric
          label="Urgent waiting"
          value={formatNumber(urgentWaiting)}
          scope="Urgent tickets still open"
          href={communicationsHref({ status: 'working', priority: 'urgent' })}
          tone={urgentWaiting > 0 ? 'attention' : 'default'}
        />
        <Metric
          label="In progress"
          value={formatNumber(inProgressCount)}
          scope={`${formatNumber(closedCount)} resolved or closed`}
          href={communicationsHref({ status: 'in_progress' })}
        />
      </section>

      <div className="flex flex-wrap gap-2 text-sm">
        <Link
          href="/whatsapp"
          className="inline-flex h-9 items-center rounded-md border border-ink-200 bg-white px-3 text-ink-700 hover:border-gold-400"
        >
          WhatsApp shops
        </Link>
        <Link
          href="/announcements"
          className="inline-flex h-9 items-center rounded-md border border-ink-200 bg-white px-3 text-ink-700 hover:border-gold-400"
        >
          Announcements
        </Link>
        <Link
          href="/activation"
          className="inline-flex h-9 items-center rounded-md border border-ink-200 bg-white px-3 text-ink-700 hover:border-gold-400"
        >
          Activation list
        </Link>
      </div>

      <SectionPanel
        title="Ticket queue"
        description={
          shopName
            ? `${TICKET_QUEUE_LABEL[queue]} for ${shopName}`
            : `${TICKET_QUEUE_LABEL[queue]} · ${formatNumber(tickets.length)} shown`
        }
        action={
          shopId || priority || queue !== 'working' ? (
            <Link href="/communications" className="text-xs font-medium text-gold-700 hover:underline">
              Clear filters
            </Link>
          ) : null
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {QUEUE_CHIPS.map((item) => (
              <Link
                key={item}
                href={communicationsHref({ status: item, priority, shopId })}
                className={chipClass(queue === item)}
              >
                {TICKET_QUEUE_LABEL[item]}
              </Link>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href={communicationsHref({ status: queue, shopId })}
              className={chipClass(!priority)}
            >
              Any priority
            </Link>
            {TICKET_PRIORITIES.map((item) => (
              <Link
                key={item}
                href={communicationsHref({ status: queue, priority: item, shopId })}
                className={chipClass(priority === item)}
              >
                {ticketPriorityLabel(item)}
              </Link>
            ))}
          </div>

          {tickets.length === 0 ? (
            <EmptyState
              title={
                queue === 'working'
                  ? 'No tickets waiting'
                  : 'No tickets match these filters'
              }
              description={
                queue === 'working'
                  ? 'New shop issues will land here. Log one if a caller needs follow-up.'
                  : 'Try another status or priority, or clear filters to return to the working queue.'
              }
            />
          ) : (
            <div className="space-y-3">
              {tickets.map((ticket) => (
                <TicketCard key={ticket.id} ticket={ticket} />
              ))}
            </div>
          )}
        </div>
      </SectionPanel>
    </PageFrame>
  );
}
