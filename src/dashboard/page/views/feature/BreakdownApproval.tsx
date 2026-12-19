import { TICKET_STATUS_NAMES } from '../../../../core/index.js';
import type { Feature } from '../../../../core/index.js';
import type { ViewProps } from '../../address.js';
import { indexBy } from '../../helpers.js';
import { ApprovalActions } from './ApprovalActions.js';

/**
 * The action on the breakdown of a Feature that awaits approval, with what the person approves:
 * the Tickets against the User stories, and the User stories that no Ticket covers marked.
 */
export function BreakdownApproval({
  feature,
  answer,
  api,
  refreshNow,
}: Pick<ViewProps, 'answer' | 'api'> & {
  feature: Feature;
  refreshNow?: (() => void) | undefined;
}) {
  return (
    <ApprovalActions
      feature={feature}
      subject="breakdown"
      configuration={answer.configuration}
      api={api}
      refreshNow={refreshNow ?? (() => undefined)}
      details={<BreakdownDetails feature={feature} />}
    />
  );
}

/** What the person sees before approving a breakdown: the Tickets against the User stories, the uncovered ones marked. */
export function BreakdownDetails({ feature }: { feature: Feature }) {
  const ticketOf = indexBy(feature.tickets);
  const uncovered = feature.userStories.filter((story) => story.tickets.length === 0);
  return (
    <>
      <p>The breakdown of {feature.name} awaits approval. Its Tickets, by User story:</p>
      <ul aria-label="Tickets against the User stories">
        {feature.userStories.map((story) => (
          <li key={story.id} aria-label={story.id}>
            <strong>{story.id}</strong> {story.text}
            {story.tickets.length === 0 ? (
              <p className="no-ticket">No Ticket covers this User story</p>
            ) : (
              <ul>
                {story.tickets.map((id) => {
                  const ticket = ticketOf.get(id);
                  return (
                    <li key={id}>
                      {id} {ticket === undefined ? 'Unknown' : TICKET_STATUS_NAMES[ticket.status]}
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {uncovered.length > 0 && (
        <p role="note" aria-label="Uncovered User stories">
          {uncovered.length === 1
            ? '1 User story has no Ticket'
            : `${uncovered.length} User stories have no Ticket`}
          : {uncovered.map(({ id }) => id).join(', ')}.
        </p>
      )}
    </>
  );
}
