import { buildProjectSnapshot, inventProject, sampleProject } from '../../core/index.js';
import type { ProjectSnapshot } from '../../core/index.js';
import type { ConfigurationProblem, ProjectConfiguration } from '../../conventions/index.js';
import type { SessionAnswer } from '../operations/session.js';
import type { SnapshotAnswer, SourceStatus } from '../operations/snapshot.js';
import type { PageApi } from './client.js';

const NOW = new Date('2026-12-01T10:00:00Z');
export const READ_AT = '2026-12-01T10:00:00.000Z';

/** A fixed snapshot of an invented shop, for the tests of the views. Later views add their own states here. */
export function shopSnapshot(): ProjectSnapshot {
  return buildProjectSnapshot({
    ...inventProject()
      .feature('customers', { title: 'Customer accounts', spec: 'approved' })
      .feature('payments', { title: 'Invoices and payments', spec: 'submitted' })
      .feature('shipping', { title: 'Shipping', spec: 'written', questions: [{ open: true }] })
      .build(),
    now: NOW,
  });
}

/** The snapshot of the sample project: ten Features, one in build, one in review, one shipped, one Blocked. */
export function sampleSnapshot(): ProjectSnapshot {
  return buildProjectSnapshot({ ...sampleProject(), now: NOW });
}

/** Every source read at `READ_AT`, in Jira, Confluence and GitHub. */
export function sourcesRead(): SourceStatus[] {
  return [
    { source: 'tracker', system: 'Jira', state: 'read', lastRead: READ_AT },
    { source: 'spec-store', system: 'Confluence', state: 'read', lastRead: READ_AT },
    { source: 'approvals', system: 'Confluence', state: 'read', lastRead: READ_AT },
    { source: 'code', system: 'GitHub', state: 'read', lastRead: READ_AT },
  ];
}

/** What the Snapshot operation answers for the invented shop. */
export function shopAnswer(
  version = '1.2.3',
  more: Partial<Extract<SnapshotAnswer, { ok: true }>> = {},
): Extract<SnapshotAnswer, { ok: true }> {
  return {
    ok: true,
    version,
    mark: 'mark-1',
    readAt: READ_AT,
    refreshIntervalSeconds: 20,
    snapshot: shopSnapshot(),
    driftSetUp: true,
    warnings: [],
    sources: sourcesRead(),
    configuration: {},
    configurationProblems: [],
    ...more,
  };
}

/** A valid Project configuration of the invented shop, as the Settings view shows it. */
export function shopConfiguration(): ProjectConfiguration {
  const ana = { name: 'Ana Pop', trackerAccount: 'ana-account', gitHostAccount: 'ana-pop' };
  return {
    tracker: { kind: 'jira', site: 'example.atlassian.net', project: 'SHOP' },
    specStore: {
      kind: 'confluence',
      site: 'example.atlassian.net',
      space: 'SHOP',
      parentPage: '1001',
      requirementsPage: '1002',
      inventoryPage: 'Legacy system',
    },
    code: { gitHost: 'github', repository: 'acme/shop', defaultBranch: 'main' },
    ticketStatusNames: {
      'needs-triage': 'Needs triage',
      'needs-info': 'Needs info',
      'ready-for-agent': 'Ready for agent',
      'ready-for-human': 'Ready for human',
      wontfix: 'Wontfix',
      'in-build': 'In progress',
      'in-review': 'In review',
      done: 'Done',
    },
    specApprovers: [ana],
    breakdownApprovers: [ana],
    ticketMovers: [{ name: 'Ion Rus', gitHostAccount: 'ion-rus' }],
    agentFactoryVersion: '1.4.0',
    refreshIntervalSeconds: 45,
    drift: {
      since: '4f2a9c1',
      exemptTypes: ['chore', 'ci'],
      ignoredPaths: ['docs/**', '*.lock'],
      acceptedCommitsFile: 'docs/agents/accepted-commits.md',
    },
  };
}

/**
 * The Snapshot answer for the Settings view: a valid configuration, or one of its variations. With
 * `problems` the refresh interval and the drift baseline could not be read and two warnings say so.
 */
export function settingsAnswer(
  variation: { problems?: boolean; specStore?: 'no-inventory'; drift?: 'off' } = {},
): Extract<SnapshotAnswer, { ok: true }> {
  let configuration = shopConfiguration();
  let configurationProblems: ConfigurationProblem[] = [];
  if (variation.specStore === 'no-inventory' && configuration.specStore?.kind === 'confluence') {
    const { inventoryPage: _inventory, ...specStore } = configuration.specStore;
    configuration = { ...configuration, specStore };
  }
  if (variation.drift === 'off') {
    const { drift: _drift, ...rest } = configuration;
    configuration = rest;
  }
  if (variation.problems === true) {
    const { refreshIntervalSeconds: _interval, drift: _drift, ...rest } = configuration;
    configuration = rest;
    configurationProblems = [
      {
        code: 'configuration-value-wrong-kind',
        severity: 'warning',
        file: 'docs/agents/agent-factory.md',
        key: 'refresh-interval-seconds',
        message: 'Set refresh-interval-seconds to a whole number between 5 and 86400.',
        place: { line: 12, column: 1, length: 24 },
      },
      {
        code: 'configuration-key-missing',
        severity: 'warning',
        file: 'docs/agents/drift.md',
        message: 'Name the commit after which commits are judged.',
        place: { line: 1, column: 1, length: 3 },
      },
    ];
  }
  return shopAnswer('1.2.3', {
    mark: 'mark-settings',
    configuration,
    configurationProblems,
  });
}

/** The sample project as the Snapshot operation answers it. */
export function sampleAnswer(): Extract<SnapshotAnswer, { ok: true }> {
  return shopAnswer('1.2.3', { snapshot: sampleSnapshot(), mark: 'mark-sample' });
}

/** A snapshot of which the tracker could not be read: the Tickets are Unknown and a warning is due. */
export function failedSourceAnswer(): Extract<SnapshotAnswer, { ok: true }> {
  return shopAnswer('1.2.3', {
    mark: 'mark-failed',
    sources: sourcesRead().map(
      (source): SourceStatus =>
        source.source === 'tracker'
          ? {
              source: 'tracker',
              system: 'Jira',
              state: 'unreadable',
              failure: 'no-credentials',
              reason:
                'No Atlassian credential: ATLASSIAN_API_TOKEN is not set. Set it to a personal API token, outside the repository.',
            }
          : source,
    ),
  });
}

/** A snapshot of which the system of the code limits requests, so that its facts are old. */
export function limitedAnswer(): Extract<SnapshotAnswer, { ok: true }> {
  return shopAnswer('1.2.3', {
    mark: 'mark-limited',
    sources: sourcesRead().map(
      (source): SourceStatus =>
        source.source === 'code'
          ? {
              ...source,
              state: 'limited',
              lastRead: '2026-12-01T09:50:00.000Z',
              ageSeconds: 600,
              retryAt: '2026-12-01T10:05:00.000Z',
            }
          : source,
    ),
  });
}

/** The answer for a project that has no Project configuration. */
export function notSetUpAnswer(): Extract<SnapshotAnswer, { ok: false }> {
  return {
    ok: false,
    version: '1.2.3',
    mark: 'mark-not-set-up',
    readAt: READ_AT,
    refreshIntervalSeconds: 20,
    lines: ['There is no Project configuration here: docs/agents/issue-tracker.md is missing.'],
    notSetUp: { skill: '/setup-agent-factory' },
  };
}

export function sessionAnswer(more: Partial<SessionAnswer> = {}): SessionAnswer {
  return {
    version: '1.2.3',
    signedInAs: [
      { system: 'Atlassian', state: 'signed-in', identity: 'ana@example.com' },
      { system: 'GitHub', state: 'not-signed-in', fix: 'Run "gh auth login" again.' },
    ],
    sources: sourcesRead(),
    refreshIntervalSeconds: 20,
    visible: true,
    ...more,
  };
}

/** The operations of the local program, answered from memory, with a record of what the page asked. */
export function fakeApi(answers: SnapshotAnswer[] = [shopAnswer()]) {
  const calls: string[] = [];
  let next = 0;
  const answerFor = (): SnapshotAnswer =>
    answers[Math.min(next++, answers.length - 1)] ?? shopAnswer();
  const api: PageApi = {
    snapshot: (since) => {
      calls.push(`snapshot ${since ?? ''}`.trim());
      const answer = answerFor();
      return Promise.resolve(
        since !== undefined && since === answer.mark
          ? {
              unchanged: true as const,
              mark: answer.mark,
              readAt: answer.readAt,
              sources: answer.ok ? answer.sources : [],
            }
          : answer,
      );
    },
    refresh: () => {
      calls.push('refresh');
      return Promise.resolve(answerFor());
    },
    session: () => {
      calls.push('session');
      return Promise.resolve(sessionAnswer());
    },
    visibility: (visible) => {
      calls.push(`visibility ${String(visible)}`);
      return Promise.resolve();
    },
  };
  return { api, calls };
}
