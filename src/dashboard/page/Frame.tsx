import { useEffect, useState } from 'react';
import type { SessionAnswer } from '../operations/session.js';
import type { SnapshotAnswer, SourceStatus } from '../operations/snapshot.js';
import type { PageApi } from './client.js';
import { projectCoverageText } from './coverage.js';
import { SUMMARY_KEYS, SUMMARY_LABELS, summaryOf } from './summary.js';
import type { Route } from './address.js';

/** The time of day of an instant, in UTC. The same on every machine. */
export function timeOf(instant: string | undefined): string {
  if (instant === undefined) return 'Unknown';
  const date = new Date(instant);
  return Number.isNaN(date.getTime()) ? 'Unknown' : `${date.toISOString().slice(11, 19)} UTC`;
}

const SOURCE_NAMES: Record<SourceStatus['source'], string> = {
  tracker: 'Tracker',
  'spec-store': 'Spec store',
  approvals: 'Approvals',
  code: 'Code',
};

const ageOf = (seconds: number): string =>
  seconds < 90
    ? `${seconds} seconds`
    : seconds < 5400
      ? `${Math.round(seconds / 60)} minutes`
      : `${Math.round(seconds / 3600)} hours`;

/** The numbers at the top of every view. Each opens the list of the Features behind it. */
export function Summary({
  answer,
  addressOf,
}: {
  answer: Extract<SnapshotAnswer, { ok: true }>;
  addressOf: (
    id: string,
    params?: Record<string, string>,
    query?: Record<string, string>,
  ) => string;
}) {
  const counts = summaryOf(answer.snapshot.features);
  const coverage = projectCoverageText(answer.snapshot.coverage);
  return (
    <nav aria-label="Summary" className="summary">
      {SUMMARY_KEYS.filter((key) => key !== 'drift' || answer.driftSetUp).map((key) => (
        <a key={key} href={addressOf('board', {}, key === 'all' ? {} : { show: key })}>
          <strong>{counts[key]}</strong> {SUMMARY_LABELS[key]}
        </a>
      ))}
      {!answer.driftSetUp && <span>Drift: not set up</span>}
      {coverage !== undefined && (
        <a href={addressOf('trace')}>
          <strong>{coverage}</strong> Legacy coverage
        </a>
      )}
    </nav>
  );
}

export function Navigation({
  routes,
  addressOf,
}: {
  routes: readonly Route[];
  addressOf: (id: string) => string;
}) {
  return (
    <nav aria-label="Views" className="views">
      {routes
        .filter((route) => route.inNavigation)
        .map((route) => (
          <a key={route.id} href={addressOf(route.id)}>
            {route.label}
          </a>
        ))}
    </nav>
  );
}

/** A warning for each source that could not be read or is limited, with the system and how to fix it. */
export function Warnings({ sources }: { sources: readonly SourceStatus[] }) {
  return (
    <div className="warnings">
      {sources.map((source) => {
        if (source.state === 'unreadable') {
          return (
            <p
              role="alert"
              key={source.source}
              className={source.failure === 'no-credentials' ? 'sign-in' : undefined}
            >
              {source.failure === 'no-credentials'
                ? 'Sign-in missing or expired for '
                : 'Could not read '}
              {source.system} ({SOURCE_NAMES[source.source]}): {source.reason}
            </p>
          );
        }
        if (source.state === 'limited') {
          return (
            <p role="alert" key={source.source}>
              {source.system} limits requests, so the {SOURCE_NAMES[source.source]} shows data that
              is {source.ageSeconds === undefined ? 'Unknown' : ageOf(source.ageSeconds)} old.
              {source.retryAt === undefined
                ? ''
                : ` It answers again from ${timeOf(source.retryAt)}.`}
            </p>
          );
        }
        return null;
      })}
    </div>
  );
}

/** When each source was last read. */
export function Freshness({ sources }: { sources: readonly SourceStatus[] }) {
  return (
    <ul aria-label="Sources" className="freshness">
      {sources.map((source) => (
        <li key={source.source}>
          {SOURCE_NAMES[source.source]}: last read {timeOf(source.lastRead)}
        </li>
      ))}
    </ul>
  );
}

/** Who the person is signed in as and which tool this is. The sign-ins themselves never reach the page. */
export function Session({ api, mark }: { api: PageApi; mark: string | undefined }) {
  const [session, setSession] = useState<SessionAnswer | 'unknown'>();
  useEffect(() => {
    let current = true;
    api.session().then(
      (answer) => current && setSession(answer),
      () => current && setSession('unknown'),
    );
    return () => {
      current = false;
    };
  }, [api, mark]);
  return (
    <details className="session">
      <summary>Session</summary>
      {session === undefined && <p>Reading the session...</p>}
      {session === 'unknown' && <p>Unknown</p>}
      {typeof session === 'object' && (
        <ul aria-label="Signed in as">
          {session.signedInAs.map((signIn) => (
            <li key={signIn.system}>
              {signIn.system}:{' '}
              {signIn.state === 'signed-in'
                ? `signed in as ${signIn.identity ?? 'Unknown'}`
                : signIn.state === 'not-signed-in'
                  ? `not signed in. ${signIn.fix ?? ''}`
                  : 'Unknown'}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
