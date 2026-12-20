import type { AcceptedCommit, DriftFinding, Feature } from '../../../../core/index.js';

import { dayOf, isDriftFinding, shortId } from '../../helpers.js';

function Finding({ finding }: { finding: DriftFinding }) {
  return (
    <li>
      <strong>
        {shortId(finding.commit)} {finding.message}
      </strong>
      <p>Author: {finding.author ?? 'Unknown'}</p>
      <p>Date: {dayOf(finding.date)}</p>
      <p>Files in the Area: {finding.files.join(', ')}</p>
      <p>
        <a href={finding.link}>Open the commit</a>
      </p>
      <p>How to clear it: {finding.clear}</p>
    </li>
  );
}

function Accepted({ commit }: { commit: AcceptedCommit }) {
  return (
    <li>
      <strong>
        {shortId(commit.commit)} {commit.message}
      </strong>
      <p>Author: {commit.author ?? 'Unknown'}</p>
      <p>Date: {dayOf(commit.date)}</p>
      <p>
        {commit.ticket !== undefined
          ? `Ticket: ${commit.ticket}`
          : `Reason: ${commit.reason ?? 'Unknown'}`}
      </p>
      <p>
        <a href={commit.link}>Open the commit</a>
      </p>
    </li>
  );
}

/** The drift findings and the accepted commits of the Feature, or the words that drift is not set up. */
export function DriftSection({ feature, driftSetUp }: { feature: Feature; driftSetUp: boolean }) {
  const findings = (feature.findings ?? [])
    .filter(({ by }) => by === 'drift')
    .flatMap(({ content }) => (isDriftFinding(content) ? [content] : []));
  const accepted = feature.acceptedCommits ?? [];
  return (
    <section aria-label="Drift">
      <h3>Drift</h3>
      {!driftSetUp ? (
        <p>Drift is not set up: the project has no drift file.</p>
      ) : (
        <>
          {findings.length === 0 ? (
            <p>No drift findings.</p>
          ) : (
            <ul aria-label="Drift findings">
              {findings.map((finding) => (
                <Finding key={finding.commit} finding={finding} />
              ))}
            </ul>
          )}
          {accepted.length === 0 ? (
            <p>No accepted commits.</p>
          ) : (
            <ul aria-label="Accepted commits">
              {accepted.map((commit) => (
                <Accepted key={commit.commit} commit={commit} />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
