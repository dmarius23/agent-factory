import type { CSSProperties } from 'react';
import { TICKET_STATUS_NAMES } from '../../../core/ticket-status.js';
import type { Feature, Ticket } from '../../../core/index.js';
import type { ViewProps } from '../address.js';
import { timeOf } from '../Frame.js';
import { Windowed } from '../Windowed.js';

/** The columns of the board, in the order of the work. Unknown is drawn only when a Ticket is Unknown. */
const COLUMNS: readonly Ticket['status'][] = [
  'needs-triage',
  'needs-info',
  'ready-for-agent',
  'ready-for-human',
  'in-build',
  'in-review',
  'done',
  'wontfix',
];

/** The room of a Ticket card in its column, with the gap below it. */
const TICKET_CARD_HEIGHT = 190;

/**
 * The Tickets by Ticket status, for one Feature (`#/tickets?feature=payments`) or for all, and the
 * feed of what changed since the local program started. It shows; nothing on it moves a Ticket.
 */
export function TicketBoard({ answer, query, addressOf }: ViewProps) {
  const only = query.feature;
  const features = answer.snapshot.features;
  const shown = only === undefined ? features : features.filter(({ name }) => name === only);
  if (only !== undefined && shown.length === 0) {
    return (
      <section aria-label="Ticket board">
        <p role="alert">
          The project has no Feature named {only}. <a href={addressOf('tickets')}>All Features</a>
        </p>
      </section>
    );
  }
  const cards = shown.flatMap((feature) => feature.tickets.map((ticket) => ({ feature, ticket })));
  const statusOf = new Map(
    features.flatMap(({ tickets }) => tickets.map(({ id, status }) => [id, status] as const)),
  );
  const columns = cards.some(({ ticket }) => ticket.status === 'unknown')
    ? [...COLUMNS, 'unknown' as const]
    : COLUMNS;
  return (
    <section aria-label="Ticket board">
      <h2>Tickets{only === undefined ? '' : ` of ${only}`}</h2>
      <label>
        Feature
        <select
          value={only ?? ''}
          onChange={(event) => {
            window.location.hash = addressOf(
              'tickets',
              {},
              event.target.value === '' ? {} : { feature: event.target.value },
            );
          }}
        >
          <option value="">All</option>
          {features.map(({ name }) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {only !== undefined && <a href={addressOf('tickets')}>All Features</a>}
      <div className="ticket-columns">
        {columns.map((status) => {
          const inColumn = cards.filter(({ ticket }) => ticket.status === status);
          const name = TICKET_STATUS_NAMES[status];
          return (
            <div key={status} className="ticket-column">
              <h3>{name}</h3>
              {inColumn.length === 0 ? (
                <p>No Ticket</p>
              ) : (
                // Only the cards that can be seen are drawn: a column may hold thousands.
                <Windowed
                  as="ul"
                  label={`Tickets ${name}`}
                  items={inColumn}
                  rowHeight={TICKET_CARD_HEIGHT}
                  keyOf={({ ticket }) => ticket.id}
                  renderItem={({ feature, ticket }, style) => (
                    <TicketCard
                      feature={feature}
                      ticket={ticket}
                      statusOf={statusOf}
                      addressOf={addressOf}
                      style={style}
                    />
                  )}
                />
              )}
            </div>
          );
        })}
      </div>
      <Feed feed={answer.feed ?? []} addressOf={addressOf} />
    </section>
  );
}

function TicketCard({
  feature,
  ticket,
  statusOf,
  addressOf,
  style,
}: {
  style: CSSProperties;
  feature: Feature;
  ticket: Ticket;
  statusOf: ReadonlyMap<string, Ticket['status']>;
  addressOf: ViewProps['addressOf'];
}) {
  return (
    <li className="ticket-card" style={{ ...style, height: TICKET_CARD_HEIGHT - 8 }}>
      <strong>{ticket.id}</strong> <a href={ticket.link}>{ticket.title}</a>
      {ticket.canStart && <mark>Can start now</mark>}
      <div>
        Feature <a href={addressOf('feature', { name: feature.name })}>{feature.name}</a>
      </div>
      <div>Assignee: {ticket.assignee ?? 'nobody'}</div>
      <div>
        {ticket.blockedBy.length === 0
          ? 'Not blocked'
          : `Blocked by ${ticket.blockedBy
              .map((id) => `${id} (${TICKET_STATUS_NAMES[statusOf.get(id) ?? 'unknown']})`)
              .join(', ')}`}
      </div>
      <div>
        {ticket.pullRequest === undefined ? (
          'No pull request'
        ) : (
          <a href={ticket.pullRequest.link} title={ticket.pullRequest.title}>
            Pull request
          </a>
        )}
      </div>
    </li>
  );
}

/** What changed between the snapshots that the local program saw, newest first. Empty after a restart. */
function Feed({
  feed,
  addressOf,
}: {
  feed: NonNullable<ViewProps['answer']['feed']>;
  addressOf: ViewProps['addressOf'];
}) {
  return (
    <section aria-label="Feed of changes">
      <h2>Changes since the dashboard was started</h2>
      {feed.length === 0 ? (
        <p>Nothing has changed since the dashboard was started.</p>
      ) : (
        <ul aria-label="Changes since the dashboard was started" className="feed">
          {feed.map((entry, index) => (
            <li key={`${entry.at}-${index}`}>
              <time dateTime={entry.at}>{timeOf(entry.at)}</time>{' '}
              <a href={addressOf('feature', { name: entry.feature })}>{entry.text}</a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
