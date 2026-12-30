export const TICKET_STATUSES = ['open', 'in_progress', 'resolved', 'closed'] as const;
export const TICKET_PRIORITIES = ['urgent', 'high', 'medium', 'low'] as const;
export const TICKET_QUEUES = ['working', 'open', 'in_progress', 'resolved', 'closed', 'all'] as const;

export type TicketStatus = (typeof TICKET_STATUSES)[number];
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];
export type TicketQueue = (typeof TICKET_QUEUES)[number];

export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
};

export const TICKET_PRIORITY_LABEL: Record<TicketPriority, string> = {
  urgent: 'Urgent',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

export const TICKET_QUEUE_LABEL: Record<TicketQueue, string> = {
  working: 'Needs action',
  open: 'Open',
  in_progress: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
  all: 'All tickets',
};

const CATEGORY_LABELS: Record<string, string> = {
  billing: 'Billing',
  technical: 'Technical',
  feature_request: 'Feature request',
  bug: 'Bug report',
  other: 'Other',
  'bug report': 'Bug report',
};

const PRIORITY_RANK: Record<TicketPriority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export function isTicketStatus(value: string | null | undefined): value is TicketStatus {
  return TICKET_STATUSES.includes(value as TicketStatus);
}

export function isTicketPriority(value: string | null | undefined): value is TicketPriority {
  return TICKET_PRIORITIES.includes(value as TicketPriority);
}

export function isTicketQueue(value: string | null | undefined): value is TicketQueue {
  return TICKET_QUEUES.includes(value as TicketQueue);
}

export function isWorkingTicketStatus(status: string | null | undefined): boolean {
  return status === 'open' || status === 'in_progress';
}

export function ticketStatusLabel(status: string | null | undefined): string {
  return isTicketStatus(status) ? TICKET_STATUS_LABEL[status] : status || 'Unknown';
}

export function ticketPriorityLabel(priority: string | null | undefined): string {
  return isTicketPriority(priority) ? TICKET_PRIORITY_LABEL[priority] : priority || 'Unknown';
}

export function ticketCategoryLabel(category: string | null | undefined): string | null {
  if (!category?.trim()) return null;
  const key = category.trim().toLowerCase();
  return CATEGORY_LABELS[key] || category.trim();
}

export function ticketPriorityRank(priority: string | null | undefined): number {
  return isTicketPriority(priority) ? PRIORITY_RANK[priority] : 9;
}

export function ticketStatusVariant(
  status: string | null | undefined
): 'warning' | 'info' | 'success' | 'secondary' {
  if (status === 'open') return 'warning';
  if (status === 'in_progress') return 'info';
  if (status === 'resolved') return 'success';
  return 'secondary';
}

export function ticketPriorityVariant(
  priority: string | null | undefined
): 'destructive' | 'warning' | 'info' | 'secondary' {
  if (priority === 'urgent') return 'destructive';
  if (priority === 'high') return 'warning';
  if (priority === 'medium') return 'info';
  return 'secondary';
}

export function shopFromTicket(shop: unknown): {
  id: string | null;
  name: string;
  email: string | null;
  phone: string | null;
} {
  const row = Array.isArray(shop) ? shop[0] : shop;
  if (!row || typeof row !== 'object') {
    return { id: null, name: 'Unknown shop', email: null, phone: null };
  }
  const record = row as {
    id?: string;
    shop_name?: string | null;
    email?: string | null;
    phone?: string | null;
    phone_number?: string | null;
  };
  return {
    id: record.id ? String(record.id) : null,
    name: record.shop_name?.trim() || 'Unknown shop',
    email: record.email?.trim() || null,
    phone: record.phone_number?.trim() || record.phone?.trim() || null,
  };
}
