import { useEffect, useState } from 'react';
import type { ConfigurationFile, Person } from '../../../conventions/index.js';
import { TICKET_STATUS_NAMES } from '../../../core/index.js';
import type { SessionAnswer } from '../../operations/session.js';
import type { ViewProps } from '../address.js';

const UNKNOWN = 'Unknown';

const FILES: readonly ConfigurationFile[] = [
  'docs/agents/issue-tracker.md',
  'docs/agents/triage-labels.md',
  'docs/agents/agent-factory.md',
  'docs/agents/drift.md',
];

const TICKET_ROLES = [
  'needs-triage',
  'needs-info',
  'ready-for-agent',
  'ready-for-human',
  'wontfix',
  'in-build',
  'in-review',
  'done',
] as const;

const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const peopleOf = (people: readonly Person[] | undefined): string =>
  people === undefined
    ? UNKNOWN
    : people.length === 0
      ? 'Nobody'
      : people
          .map(({ name, trackerAccount, gitHostAccount }) => {
            const accounts = [
              trackerAccount === undefined ? undefined : `Tracker ${trackerAccount}`,
              gitHostAccount === undefined ? undefined : `git host ${gitHostAccount}`,
            ].filter((account) => account !== undefined);
            return accounts.length === 0 ? name : `${name} (${accounts.join(', ')})`;
          })
          .join('; ');

/** The lines of each file of the Project configuration, as the tool understood it. */
function linesOf(
  configuration: ViewProps['answer']['configuration'],
): Record<ConfigurationFile, string[] | string> {
  const { tracker, specStore, code, ticketStatusNames, drift } = configuration;
  const trackerLine = (): string => {
    if (tracker === undefined) return `Tracker: ${UNKNOWN}`;
    switch (tracker.kind) {
      case 'jira':
        return `Tracker: Jira, site ${tracker.site}, project ${tracker.project}`;
      case 'github-issues':
        return `Tracker: GitHub Issues, repository ${tracker.repository}`;
      case 'local-markdown':
        return `Tracker: files of the repository, folder ${tracker.folder}`;
    }
  };
  const specStoreLine = (): string => {
    if (specStore === undefined) return `Spec store: ${UNKNOWN}`;
    if (specStore.kind === 'confluence') {
      return `Spec store: Confluence, site ${specStore.site}, space ${specStore.space}, parent page ${specStore.parentPage}${
        specStore.requirementsPage === undefined
          ? ''
          : `, requirements page ${specStore.requirementsPage}`
      }, ${
        specStore.inventoryPage === undefined
          ? 'no inventory: coverage is off'
          : `inventory page ${specStore.inventoryPage}`
      }`;
    }
    return `Spec store: files of the repository, folder ${specStore.folder}${
      specStore.requirementsFile === undefined
        ? ''
        : `, requirements file ${specStore.requirementsFile}`
    }, ${
      specStore.inventoryFile === undefined
        ? 'no inventory: coverage is off'
        : `inventory file ${specStore.inventoryFile}`
    }`;
  };
  return {
    'docs/agents/issue-tracker.md': [
      trackerLine(),
      specStoreLine(),
      code === undefined
        ? `Code: ${UNKNOWN}`
        : `Code: ${code.gitHost}, repository ${code.repository}, default branch ${code.defaultBranch}`,
    ],
    'docs/agents/triage-labels.md': TICKET_ROLES.map(
      (role) => `${TICKET_STATUS_NAMES[role]}: ${ticketStatusNames?.[role] ?? UNKNOWN}`,
    ),
    'docs/agents/agent-factory.md': [
      `Spec approvers: ${peopleOf(configuration.specApprovers)}`,
      `Breakdown approvers: ${peopleOf(configuration.breakdownApprovers)}`,
      `May move a Ticket: ${peopleOf(configuration.ticketMovers)}`,
      `Refresh interval: ${configuration.refreshIntervalSeconds === undefined ? UNKNOWN : `${configuration.refreshIntervalSeconds} seconds`}`,
      `Pinned version: ${configuration.agentFactoryVersion ?? UNKNOWN}`,
    ],
    'docs/agents/drift.md':
      drift === undefined
        ? 'Drift is not set up: the project has no such file.'
        : [
            `Judged after commit: ${drift.since}`,
            `Exempt commit types: ${drift.exemptTypes.join(', ')}`,
            `Ignored paths: ${drift.ignoredPaths.join(', ')}`,
            `Accepted commits file: ${drift.acceptedCommitsFile}`,
          ],
  };
}

function SignIns({ api }: Pick<ViewProps, 'api'>) {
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
  }, [api]);
  if (session === undefined) return <p>Reading the sign-ins...</p>;
  if (session === 'unknown') return <p>Unknown</p>;
  return (
    <ul aria-label="Signed in as">
      {session.signedInAs.map((signIn) => (
        <li key={signIn.system}>
          {signIn.system}:{' '}
          {signIn.state === 'signed-in'
            ? `signed in as ${signIn.identity ?? UNKNOWN}`
            : signIn.state === 'not-signed-in'
              ? `not signed in. ${signIn.fix ?? ''}`.trim()
              : UNKNOWN}
        </li>
      ))}
    </ul>
  );
}

/** The Project configuration as the tool understood it, by file, with its problems and the sign-ins. It changes nothing. */
export function SettingsView({ answer, api }: ViewProps) {
  const lines = linesOf(answer.configuration);
  const { configurationProblems: problems } = answer;
  return (
    <section aria-label="Settings">
      <h2>Settings</h2>
      <p>
        This is the Project configuration as the tool read it. Change a setting in the file named
        above each part, in the repository: this page cannot save one.
      </p>
      {FILES.map((file) => {
        const part = lines[file];
        return (
          <section key={file} aria-label={file}>
            <h3>{file}</h3>
            {typeof part === 'string' ? (
              <p>{part}</p>
            ) : (
              <ul>
                {part.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      <section aria-label="Problems in the configuration">
        <h3>Problems</h3>
        {problems.length === 0 ? (
          <p>No problem in the Project configuration.</p>
        ) : (
          <ul aria-label="Problems">
            {problems.map((problem) => (
              <li
                key={`${problem.file}:${problem.key ?? ''}:${problem.code}:${problem.place.line}`}
              >
                {sentence(problem.severity)} in {problem.file}
                {problem.key === undefined ? '' : `, key ${problem.key}`}: {problem.message}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-label="Sign-ins and version">
        <h3>Signed in as</h3>
        <SignIns api={api} />
        <p>agent-factory {answer.version}</p>
      </section>
    </section>
  );
}
