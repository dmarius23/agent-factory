import { TICKET_STATUS_NAMES } from '../../../../core/index.js';
import type { Feature } from '../../../../core/index.js';

/** The Tickets of the Feature with their status, blockers, pull request and commits. */
export function TicketsSection({ feature }: { feature: Feature }) {
  if (feature.tickets.length === 0) return <p>No Tickets yet.</p>;
  return (
    <ul aria-label="Tickets">
      {feature.tickets.map((ticket) => (
        <li key={ticket.id} aria-label={ticket.id}>
          <a href={ticket.link}>{ticket.id}</a> {ticket.title}:{' '}
          <span className="ticket-status">{TICKET_STATUS_NAMES[ticket.status]}</span>
          <p>Blocked by: {ticket.blockedBy.length === 0 ? 'none' : ticket.blockedBy.join(', ')}</p>
          <p>
            Pull request:{' '}
            {ticket.pullRequest === undefined ? (
              'none'
            ) : (
              <a href={ticket.pullRequest.link}>{ticket.pullRequest.title}</a>
            )}
          </p>
          <p>
            Commits:{' '}
            {ticket.commits.length === 0
              ? 'none'
              : ticket.commits.map((commit, index) => (
                  <span key={commit.link}>
                    {index > 0 && ', '}
                    <a href={commit.link}>{commit.message}</a>
                    {commit.onDefaultBranch ? '' : ' (not merged)'}
                  </span>
                ))}
          </p>
        </li>
      ))}
    </ul>
  );
}
