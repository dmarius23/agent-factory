import { readCoverage } from '../../../../core/index.js';
import type { Feature } from '../../../../core/index.js';
import { percentText } from '../../coverage.js';

/**
 * The legacy coverage of the Feature, as the snapshot holds it: the counts with the gaps, or
 * Unknown, or Not applicable. A project without an inventory has no finding, so nothing is drawn.
 */
export function CoverageSection({ feature }: { feature: Feature }) {
  const finding = readCoverage(feature);
  if (finding === undefined) return null;
  const provisional = finding.provisional
    ? ' This result is provisional: nobody has confirmed the inventory.'
    : '';
  return (
    <div role="group" aria-label="Legacy coverage" className="feature-coverage">
      {finding.state === 'counted' ? (
        <>
          <p>
            Legacy coverage: {percentText(finding.percent, false)}. {finding.covered} covered,{' '}
            {finding.inDraft} in draft, {finding.retired} retired, {finding.gaps}{' '}
            {finding.gaps === 1 ? 'gap' : 'gaps'} of {finding.total}.{provisional}
          </p>
          {finding.gapList.length > 0 && (
            <ul aria-label="Gaps">
              {finding.gapList.map((gap) => (
                <li key={gap.name}>
                  {gap.name} ({gap.kind}) in {gap.where}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <p>
          Legacy coverage: {finding.state === 'unknown' ? 'Unknown' : 'Not applicable'}.
          {finding.state === 'unknown' &&
            ' The Spec was extracted and no entry point of the inventory is assigned to this Feature.'}
          {provisional}
        </p>
      )}
    </div>
  );
}
