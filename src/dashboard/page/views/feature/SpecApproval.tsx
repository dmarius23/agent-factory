import type { Feature } from '../../../../core/index.js';
import type { ViewProps } from '../../address.js';
import { ApprovalActions } from './ApprovalActions.js';
import { comparisonLink } from './spec-comparison.js';

/** The action on the Spec of a Feature that awaits approval, with what the person approves: the version, and what changed. */
export function SpecApproval({
  feature,
  answer,
  api,
  refreshNow,
}: Pick<ViewProps, 'answer' | 'api'> & {
  feature: Feature;
  refreshNow?: (() => void) | undefined;
}) {
  const { spec, specApproval } = feature;
  return (
    <ApprovalActions
      feature={feature}
      subject="spec"
      configuration={answer.configuration}
      api={api}
      refreshNow={refreshNow ?? (() => undefined)}
      details={
        spec === undefined ? undefined : (
          <p>
            Version {spec.version} of the Spec awaits approval.{' '}
            {specApproval === undefined ? (
              'It was never approved: there is nothing to compare.'
            ) : (
              <>
                {specApproval.ofCurrentVersion
                  ? `It has not changed since the last approval, of version ${specApproval.version}.`
                  : `It changed since the last approval, of version ${specApproval.version}.`}{' '}
                <a href={comparisonLink(spec.link, specApproval.version, spec.version)}>
                  Compare the versions in the store
                </a>
              </>
            )}
          </p>
        )
      }
    />
  );
}
