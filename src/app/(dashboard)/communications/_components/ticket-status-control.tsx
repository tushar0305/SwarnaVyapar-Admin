'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { updateSupportTicketStatus } from '@/services/communication.service';
import {
  TICKET_STATUSES,
  TICKET_STATUS_LABEL,
  isTicketStatus,
  type TicketStatus,
} from '@/lib/support-tickets';

export function TicketStatusControl({
  ticketId,
  status,
  resolution,
}: {
  ticketId: string;
  status: string;
  resolution?: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState(resolution || '');
  const current = isTicketStatus(status) ? status : 'open';

  function onStatusChange(next: TicketStatus) {
    startTransition(async () => {
      try {
        await updateSupportTicketStatus(
          ticketId,
          next,
          next === 'resolved' || next === 'closed' ? note || undefined : undefined
        );
        toast.success(`Marked ${TICKET_STATUS_LABEL[next].toLowerCase()}`);
        router.refresh();
      } catch (e: unknown) {
        toast.error(e instanceof Error ? e.message : 'Update failed');
      }
    });
  }

  return (
    <div className="flex w-full flex-col gap-2 sm:w-44 sm:items-end">
      <label className="sr-only" htmlFor={`ticket-status-${ticketId}`}>
        Ticket status
      </label>
      <select
        id={`ticket-status-${ticketId}`}
        value={current}
        disabled={pending}
        onChange={(e) => {
          if (isTicketStatus(e.target.value)) onStatusChange(e.target.value);
        }}
        className="h-9 w-full rounded-md border border-ink-300 bg-white px-2 text-sm"
      >
        {TICKET_STATUSES.map((item) => (
          <option key={item} value={item}>
            {TICKET_STATUS_LABEL[item]}
          </option>
        ))}
      </select>
      <input
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Reply or resolution note"
        className="h-8 w-full rounded-md border border-ink-200 px-2 text-xs"
      />
    </div>
  );
}
