import { FEATURE_STATUS_NAMES } from '../../../../core/feature-status.js';
import type { Actor, Feature } from '../../../../core/index.js';
import type { ViewProps } from '../../address.js';
import { FeatureLink } from '../../FeatureLink.js';

const ROLE_NAMES: Record<Actor['role'], string> = {
  'feature-owner': 'Feature owner',
  'question-assignee': 'Question assignee',
  'spec-approver': 'Spec approver',
  'breakdown-approver': 'breakdown approver',
  'ticket-assignee': 'Ticket assignee',
  reviewer: 'reviewer',
  agent: 'agent',
};

const marksOf = (feature: Feature): string[] => [
  ...(feature.blocked ? ['Blocked'] : []),
  ...(feature.drift ? ['Drift'] : []),
];

/** The head of the Feature page: Feature status, marks, owner, who acts next, dependencies both ways. */
export function FeatureHead({
  feature,
  addressOf,
}: {
  feature: Feature;
  addressOf: ViewProps['addressOf'];
}) {
  const marks = marksOf(feature);
  const { actsNext } = feature;
  return (
    <div role="group" aria-label="Feature head" className="feature-head">
      <p>
        Feature status:{' '}
        <span className="feature-status">{FEATURE_STATUS_NAMES[feature.status]}</span>
      </p>
      <p>Marks: {marks.length === 0 ? 'none' : marks.join(', ')}</p>
      <p>Owner: {feature.owner?.name ?? 'Unknown'}</p>
      <p>
        Acts next:{' '}
        {actsNext.actors.length === 0
          ? `nobody (waiting on ${actsNext.waitingOn})`
          : actsNext.actors
              .map(
                ({ role, person }) =>
                  `${ROLE_NAMES[role]}${person === undefined ? '' : ` ${person.name}`}`,
              )
              .join(', ')}
      </p>
      <h3>Waits for</h3>
      <ul aria-label="Waits for">
        {feature.waitsFor.map(({ feature: name, stage, status }) => (
          <li key={name}>
            <FeatureLink name={name} addressOf={addressOf} /> needs {stage} (
            {FEATURE_STATUS_NAMES[status]})
          </li>
        ))}
        {feature.dependenciesUnknown.map(({ feature: name, stage }) => (
          <li key={name}>
            <FeatureLink name={name} addressOf={addressOf} /> needs {stage} (Unknown)
          </li>
        ))}
      </ul>
      <h3>Waited for by</h3>
      <ul aria-label="Waited for by">
        {feature.waitedForBy.map((name) => (
          <li key={name}>
            <FeatureLink name={name} addressOf={addressOf} />
          </li>
        ))}
      </ul>
    </div>
  );
}
