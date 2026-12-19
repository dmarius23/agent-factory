import { TICKET_STATUS_NAMES } from '../core/index.js';
import type { Feature } from '../core/index.js';
import { widest } from './column-width.js';

/** One line per Ticket of the Feature: its Ticket ID, its Ticket status and its title, in three columns. */
export function ticketLines(feature: Feature): string[] {
  const rows = feature.tickets.map((ticket) => ({
    id: ticket.id,
    status: TICKET_STATUS_NAMES[ticket.status],
    title: ticket.title,
  }));
  const idWidth = widest(rows.map((row) => row.id));
  const statusWidth = widest(rows.map((row) => row.status));
  return rows.map(
    (row) => `  ${row.id.padEnd(idWidth)}  ${row.status.padEnd(statusWidth)}  ${row.title}`,
  );
}
