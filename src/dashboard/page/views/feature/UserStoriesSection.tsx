import { TICKET_STATUS_NAMES } from '../../../../core/index.js';
import type { Feature, SnapshotUserStory } from '../../../../core/index.js';

/** Each User story with its Tickets and their status. A User story without a Ticket is marked. */
export function UserStoriesSection({ feature }: { feature: Feature }) {
  const ticketOf = new Map(feature.tickets.map((ticket) => [ticket.id, ticket]));
  return (
    <ul aria-label="User stories" className="user-stories">
      {feature.userStories.map((story) => (
        <li key={story.id} aria-label={story.id}>
          <strong>{story.id}</strong> {story.text}
          <p className="trace">Traces to: {traceOf(story)}</p>
          {story.evidence !== undefined && (
            <p className="evidence">Evidence: {story.evidence.join('; ')}</p>
          )}
          {questionLines(story, feature).map((line) => (
            <p key={line.id} className="question-of-story">
              {line.verb} <a href={line.link}>{line.id}</a> ({line.open ? 'open' : 'answered'})
            </p>
          ))}
          {story.tickets.length === 0 ? (
            <p className="no-ticket" role="note">
              No Ticket for this User story
            </p>
          ) : (
            <ul aria-label={`Tickets of ${story.id}`}>
              {story.tickets.map((id) => {
                const ticket = ticketOf.get(id);
                return (
                  <li key={id}>
                    {ticket === undefined ? id : <a href={ticket.link}>{id}</a>}{' '}
                    {ticket === undefined ? 'Unknown' : TICKET_STATUS_NAMES[ticket.status]}
                  </li>
                );
              })}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

/** What the User story traces to, as the Spec says: Requirements and legacy entry points. */
function traceOf(story: SnapshotUserStory): string {
  const targets = [...story.requirements, ...story.legacyEntryPoints];
  return targets.length === 0 ? 'nothing' : targets.join(', ');
}

/** The Questions an extracted User story names: the one it waits for, and the one that settled it. */
function questionLines(story: SnapshotUserStory, feature: Feature) {
  const known = new Map(feature.questions.map((question) => [question.id, question]));
  const lines = [
    ...(story.openQuestions ?? []).map((id) => ({ verb: 'Waits for', id })),
    ...(story.decidedBy ?? []).map((id) => ({ verb: 'Decided by', id })),
  ];
  return lines.map(({ verb, id }) => ({
    verb,
    id,
    open: known.get(id)?.open ?? false,
    link: known.get(id)?.link ?? feature.link,
  }));
}
