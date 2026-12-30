'use server';

import { revalidatePath } from 'next/cache';
import { getServiceRoleClient } from '@/lib/supabase/admin';
import { authActorId, isUuid } from '@/lib/admin-ids';
import {
  isTicketPriority,
  isTicketStatus,
  isWorkingTicketStatus,
  ticketPriorityRank,
  type TicketPriority,
  type TicketStatus,
} from '@/lib/support-tickets';
import {
  requireSuperAdmin,
  requireAdminPermission,
  logAdminAction,
  assertAdminPermission,
} from './admin-auth.service';
import { fanOutShopNotifications } from './shop-inbox.service';

interface EmailMessage {
  to: string[];
  subject: string;
  body: string;
  isHtml?: boolean;
}

interface Notification {
  shopId: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'success' | 'error';
  actionUrl?: string;
  expiresAt?: string;
}

interface SupportTicket {
  shopId: string;
  subject: string;
  description: string;
  priority: TicketPriority;
  status: TicketStatus;
  category?: string;
}

export type SupportTicketRow = {
  id: string;
  shop_id: string;
  subject: string;
  description: string;
  priority: string;
  status: string;
  category: string | null;
  resolution: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  shop:
    | {
        id: string;
        shop_name: string | null;
        email: string | null;
        phone_number: string | null;
      }
    | {
        id: string;
        shop_name: string | null;
        email: string | null;
        phone_number: string | null;
      }[]
    | null;
};

export type SupportTicketFilters = {
  status?: string;
  queue?: 'working' | 'all';
  priority?: string;
  shopId?: string;
};

function revalidateTicketSurfaces(shopId?: string | null) {
  revalidatePath('/communications');
  revalidatePath('/overview');
  if (shopId) revalidatePath(`/shops/${shopId}`);
}

function sortTicketsForQueue(rows: SupportTicketRow[], working: boolean) {
  return [...rows].sort((a, b) => {
    if (working) {
      const rank = ticketPriorityRank(a.priority) - ticketPriorityRank(b.priority);
      if (rank !== 0) return rank;
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    }
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
}

const EMAIL_NOT_CONFIGURED =
  'Email delivery is not configured. Use WhatsApp, mailto, or the shop in-app inbox.';

/**
 * No email provider is wired. Do not claim mail was sent.
 */
export async function sendEmailToShops(shopIds: string[], message: EmailMessage) {
  await assertAdminPermission('manage_shops');
  return {
    success: false as const,
    sentCount: 0,
    recipients: [] as string[],
    skipped: true as const,
    reason: EMAIL_NOT_CONFIGURED,
    requested: shopIds.length,
    subject: message.subject,
  };
}

/**
 * Fan-out into public.notifications — the shop Notification Center inbox.
 */
export async function sendNotificationToShops(shopIds: string[], notification: Notification) {
  await assertAdminPermission('manage_shops');
  const sentCount = await fanOutShopNotifications({
    shopIds,
    title: notification.title,
    message: notification.message,
    type: notification.type,
    link: notification.actionUrl ?? null,
  });

  await logAdminAction(
    'notification_sent',
    'shop',
    shopIds.length === 1 ? shopIds[0] : null,
    {
      recipients: shopIds,
      title: notification.title,
      type: notification.type,
      sentCount,
    },
    `Sent ${notification.type} inbox notice to ${sentCount} shops`
  );

  return {
    success: true as const,
    sentCount,
  };
}

/**
 * Broadcast to active shops. Inbox writes are real; email is not sent.
 */
export async function broadcastMessage(message: {
  title: string;
  body: string;
  type: 'email' | 'notification' | 'both';
  priority: 'normal' | 'high';
}) {
  await assertAdminPermission('manage_shops');
  const supabase = getServiceRoleClient();

  const { data: shops, error } = await supabase
    .from('shops')
    .select('id, email')
    .eq('is_active', true)
    .or('is_suspended.eq.false,is_suspended.is.null');

  if (error) throw error;
  if (!shops || shops.length === 0) {
    throw new Error('No active shops found');
  }

  const shopIds = shops.map((s) => s.id);
  const results: {
    email?: Awaited<ReturnType<typeof sendEmailToShops>>;
    notification?: Awaited<ReturnType<typeof sendNotificationToShops>>;
  } = {};

  if (message.type === 'email' || message.type === 'both') {
    results.email = await sendEmailToShops(shopIds, {
      to: shops.filter((s) => s.email).map((s) => s.email!),
      subject: message.title,
      body: message.body,
      isHtml: true,
    });
  }

  if (message.type === 'notification' || message.type === 'both') {
    results.notification = await sendNotificationToShops(shopIds, {
      shopId: '',
      title: message.title,
      message: message.body,
      type: message.priority === 'high' ? 'warning' : 'info',
    });
  }

  const inboxSent = results.notification?.sentCount ?? 0;
  return {
    success: inboxSent > 0 || message.type === 'notification',
    totalShops: shopIds.length,
    inboxSent,
    emailSkipped: Boolean(results.email?.skipped),
    results,
  };
}

/**
 * Create support ticket (admin-initiated on behalf of a shop)
 */
export async function createSupportTicket(ticket: Omit<SupportTicket, 'status'>) {
  const admin = await assertAdminPermission('manage_shops');
  const supabase = getServiceRoleClient();

  const { data, error } = await supabase
    .from('support_tickets')
    .insert({
      shop_id: ticket.shopId,
      subject: ticket.subject,
      description: ticket.description,
      priority: ticket.priority,
      status: 'open',
      category: ticket.category || null,
      created_by: authActorId(admin),
    })
    .select()
    .single();

  if (error) throw error;

  await logAdminAction(
    'support_ticket_created',
    'support',
    data.id,
    {
      shopId: ticket.shopId,
      priority: ticket.priority,
      subject: ticket.subject,
    },
    `Created ${ticket.priority} priority support ticket`
  );

  revalidateTicketSurfaces(ticket.shopId);
  return data;
}

/**
 * Get all support tickets
 */
export async function getAllSupportTickets(
  filters?: SupportTicketFilters
): Promise<SupportTicketRow[]> {
  await requireAdminPermission('manage_shops');
  const supabase = getServiceRoleClient();

  let query = supabase
    .from('support_tickets')
    .select(
      `
      id,
      shop_id,
      subject,
      description,
      priority,
      status,
      category,
      resolution,
      created_at,
      updated_at,
      resolved_at,
      shop:shops(id, shop_name, email, phone_number)
    `
    )
    .order('created_at', { ascending: false })
    .limit(200);

  if (filters?.status && isTicketStatus(filters.status)) {
    query = query.eq('status', filters.status);
  } else if (filters?.queue === 'working') {
    query = query.in('status', ['open', 'in_progress']);
  }
  if (filters?.priority && isTicketPriority(filters.priority)) {
    query = query.eq('priority', filters.priority);
  }
  if (filters?.shopId && isUuid(filters.shopId)) {
    query = query.eq('shop_id', filters.shopId);
  }

  const { data, error } = await query;
  if (error) throw error;

  const rows = (data || []) as SupportTicketRow[];
  const working =
    filters?.queue === 'working' ||
    filters?.status === 'open' ||
    filters?.status === 'in_progress';
  return sortTicketsForQueue(rows, working);
}

/**
 * Working tickets for the control center after login.
 * Open and in-progress only, urgent first.
 */
export async function getOpenTicketsForDashboard(limit = 50): Promise<SupportTicketRow[]> {
  await requireAdminPermission('view_analytics');
  const supabase = getServiceRoleClient();
  const { data, error } = await supabase
    .from('support_tickets')
    .select(
      `
      id,
      shop_id,
      subject,
      description,
      priority,
      status,
      category,
      resolution,
      created_at,
      updated_at,
      resolved_at,
      shop:shops(id, shop_name, email, phone_number)
    `
    )
    .in('status', ['open', 'in_progress'])
    .order('created_at', { ascending: true })
    .limit(50);

  if (error) throw error;
  return sortTicketsForQueue((data || []) as SupportTicketRow[], true).slice(0, limit);
}

/**
 * Update support ticket status
 */
export async function updateSupportTicketStatus(
  ticketId: string,
  status: TicketStatus,
  resolution?: string
) {
  const admin = await assertAdminPermission('manage_shops');
  if (!isTicketStatus(status)) {
    throw new Error('Invalid ticket status');
  }
  const supabase = getServiceRoleClient();

  const updates: Record<string, string | null> = {
    status,
    updated_at: new Date().toISOString(),
  };

  if (status === 'resolved' || status === 'closed') {
    updates.resolved_at = new Date().toISOString();
    updates.resolved_by = authActorId(admin);
    if (resolution) {
      updates.resolution = resolution;
    }
  } else if (isWorkingTicketStatus(status)) {
    updates.resolved_at = null;
    updates.resolved_by = null;
  }

  const { data, error } = await supabase
    .from('support_tickets')
    .update(updates)
    .eq('id', ticketId)
    .select('shop_id')
    .maybeSingle();

  if (error) throw error;

  await logAdminAction(
    'support_ticket_updated',
    'support',
    ticketId,
    { status, resolution },
    `Updated ticket status to ${status}`
  );

  revalidateTicketSurfaces(data?.shop_id);
}

/**
 * Get communication history for a shop
 */
export async function getShopCommunicationHistory(shopId: string) {
  await requireSuperAdmin();
  const supabase = getServiceRoleClient();

  const [notifications, tickets] = await Promise.all([
    supabase
      .from('notifications')
      .select('id, title, message, type, link, read, created_at')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
      .limit(20),
    supabase
      .from('support_tickets')
      .select('*')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
      .limit(10),
  ]);

  return {
    emails: [] as const,
    notifications: notifications.data || [],
    tickets: tickets.data || [],
  };
}
