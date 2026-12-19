import type { Feature } from '../../../../core/index.js';
import { SPEC_STATE_NAMES, dayOf, specStateOf } from './spec-state.js';

/** The state of the Spec, its approval, and the links to the Spec and the record of the Feature. */
export function SpecSection({ feature }: { feature: Feature }) {
  const { spec, specApproval } = feature;
  return (
    <div role="group" aria-label="Spec" className="feature-spec">
      <p>Spec state: {SPEC_STATE_NAMES[specStateOf(feature)]}</p>
      {specApproval !== undefined && (
        <p>
          Approved version {specApproval.version} by {specApproval.by.name} on{' '}
          {dayOf(specApproval.at)}. <a href={specApproval.link}>Open the approval</a>
        </p>
      )}
      {spec !== undefined && (
        <p>
          {specApproval === undefined
            ? 'Never approved. '
            : specApproval.ofCurrentVersion
              ? 'Edited since: no. '
              : 'Edited since: yes. '}
          Current version {spec.version} edited {dayOf(spec.editedAt)} by {spec.editedBy}.
        </p>
      )}
      <p>
        {spec !== undefined && <a href={spec.link}>Open the Spec</a>}{' '}
        <a href={feature.link}>Open the Feature record</a>
      </p>
    </div>
  );
}
