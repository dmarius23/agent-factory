import { buildProjectSnapshot, inventProject, sampleProject } from '../../core/index.js';
import type { ProjectSnapshot } from '../../core/index.js';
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
    ...more,
  };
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

/**
 * An invented shop with problems of several kinds and severities: a Feature record that the parser
 * rejects (error), a dependency on a Feature that does not exist (error), a drift finding, a gap in
 * the legacy coverage, an entry point that no Feature owns, and a file that lies in no Area.
 */
export function problemsSnapshot(): ProjectSnapshot {
  return buildProjectSnapshot({
    ...inventProject()
      .feature('payments', {
        title: 'Invoices and payments',
        spec: 'approved',
        area: 'src/payments/**',
        dependsOn: ['ghost@shipped'],
        userStories: [{ tracesTo: 'legacy:GET /invoices' }],
      })
      .feature('customers', {
        title: 'Customer accounts',
        spec: 'approved',
        area: 'src/customers/**',
      })
      .feature('broken', { record: 'no feature line here' })
      .commit({ id: 'abcdef1234567', message: 'Fix', paths: ['src/payments/a.ts'] })
      .files('src/payments/a.ts', 'src/misc/x.ts')
      .inventory(
        { name: 'GET /invoices', feature: 'payments' },
        { name: 'GET /gap', feature: 'payments' },
        { name: 'GET /orphans' },
      )
      .build(),
    now: NOW,
  });
}

/** The Snapshot answer for `problemsSnapshot`. */
export function problemsAnswer(): Extract<SnapshotAnswer, { ok: true }> {
  return shopAnswer('1.2.3', { snapshot: problemsSnapshot(), mark: 'mark-problems' });
}

/** The Snapshot answer for a snapshot of a Feature without a single problem or finding. */
export function cleanAnswer(): Extract<SnapshotAnswer, { ok: true }> {
  const snapshot = buildProjectSnapshot({
    ...inventProject().feature('customers', { spec: 'approved' }).build(),
    now: NOW,
  });
  return shopAnswer('1.2.3', { snapshot, mark: 'mark-clean' });
}

/** An invented shop with Tickets in most Ticket statuses, for the Ticket board. */
export function ticketBoardAnswer(
  feed: NonNullable<Extract<SnapshotAnswer, { ok: true }>['feed']> = [],
): Extract<SnapshotAnswer, { ok: true }> {
  const ion = { name: 'Ion Radu', account: 'ionradu' };
  const snapshot = buildProjectSnapshot({
    ...inventProject()
      .feature('payments', {
        title: 'Invoices and payments',
        spec: 'approved',
        breakdown: 'approved',
        tickets: [
          { title: 'Issue invoices', work: ['commit-on-default-branch'] },
          { title: 'Take card payments', blockedBy: ['payments.T1'] },
          { title: 'Send receipts', work: ['open-pull-request'], assignee: ion },
          { title: 'Refund payments', blockedBy: ['payments.T3'] },
        ],
      })
      .feature('customers', {
        title: 'Customer accounts',
        spec: 'approved',
        breakdown: 'approved',
        tickets: [
          { title: 'Sign up', status: 'Needs info' },
          { title: 'Reset passwords', status: 'Ready for human' },
          { title: 'Export accounts', work: ['unmerged-branch'], assignee: ion },
          { title: 'Merge duplicates', status: "Won't do" },
        ],
      })
      .build(),
    now: NOW,
  });
  return shopAnswer('1.2.3', { snapshot, mark: 'mark-ticket-board', feed });
}

/**
 * The dependency map's invented project: `customers` shipped, `payments` in build and holding up
 * `shipping` and `reports`, `invoices` with both dependencies met, a circle between `alpha` and
 * `beta`, and `orphan`, which depends on `ghost`, a Feature that does not exist.
 */
export function mapSnapshot(): ProjectSnapshot {
  const built = { spec: 'approved', breakdown: 'approved' } as const;
  return buildProjectSnapshot({
    ...inventProject()
      .feature('customers', {
        title: 'Customer accounts',
        ...built,
        tickets: [{ work: ['commit-on-default-branch'] }],
      })
      .feature('payments', {
        title: 'Invoices and payments',
        ...built,
        tickets: [{ work: ['unmerged-branch'] }],
      })
      .feature('invoices', {
        title: 'Invoice list',
        spec: 'submitted',
        dependsOn: ['payments@spec-approved', 'customers@shipped'],
      })
      .feature('shipping', { title: 'Shipping', spec: 'written', dependsOn: ['payments@shipped'] })
      .feature('reports', { title: 'Reports', dependsOn: ['payments@shipped'] })
      .feature('alpha', { title: 'Alpha', dependsOn: ['beta@shipped'] })
      .feature('beta', { title: 'Beta', dependsOn: ['alpha@shipped'] })
      .feature('orphan', { title: 'Orphan', dependsOn: ['ghost@shipped'] })
      .build(),
    now: NOW,
  });
}

/** The map's project as the Snapshot operation answers it. */
export function mapAnswer(): Extract<SnapshotAnswer, { ok: true }> {
  return shopAnswer('1.2.3', { snapshot: mapSnapshot(), mark: 'mark-map' });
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

/**
 * An invented shop for the board: one Feature in most columns, a Blocked one, one with drift, two
 * owners, and a Dropped one. Ana Pop owns what is not named, Ion Radu owns payments and basket.
 */
export function boardSnapshot(): ProjectSnapshot {
  const ion = { name: 'Ion Radu', account: 'acc-ion' };
  return buildProjectSnapshot({
    ...inventProject()
      .feature('customers', { title: 'Customer accounts', spec: 'approved' })
      .feature('payments', { title: 'Invoices and payments', spec: 'submitted', owner: ion })
      .feature('shipping', { title: 'Shipping', spec: 'written', questions: [{ open: true }] })
      .feature('returns', { title: 'Returns', dependsOn: ['payments@spec-approved'] })
      .feature('basket', {
        title: 'Shopping basket',
        spec: 'approved',
        area: 'src/basket/**',
        breakdown: 'approved',
        owner: ion,
        tickets: [{ work: ['commit-on-default-branch'] }, {}],
      })
      .feature('vouchers', { title: 'Gift vouchers', dropped: true })
      .commit({ message: 'Tweak the basket', paths: ['src/basket/total.ts'] })
      .build(),
    now: NOW,
  });
}

/** What the Snapshot operation answers for the board's shop. */
export function boardAnswer(): Extract<SnapshotAnswer, { ok: true }> {
  return shopAnswer('1.2.3', { snapshot: boardSnapshot(), mark: 'mark-board' });
}

/** A shop whose approvals could not be read, so that its Features have the Feature status Unknown. */
export function unknownStatusAnswer(): Extract<SnapshotAnswer, { ok: true }> {
  const project = inventProject()
    .feature('customers', { title: 'Customer accounts', spec: 'approved' })
    .build();
  const snapshot = buildProjectSnapshot({
    ...project,
    sources: {
      ...project.sources,
      unreadable: [{ source: 'approvals', reason: 'Confluence could not be reached.' }],
    },
    now: NOW,
  });
  return shopAnswer('1.2.3', { snapshot, mark: 'mark-unknown' });
}

const mara = { name: 'Mara Dan', account: '712020:ffee' };

/**
 * The Feature page of the invented shop: `payments` has an approved Spec that was edited since, a
 * User story without a Ticket, an open and an answered Question, and Tickets with a blocker, a
 * pull request and a commit. `shipping` waits for `payments`.
 */
export function featurePageAnswer(): Extract<SnapshotAnswer, { ok: true }> {
  const project = inventProject()
    .feature('payments', {
      title: 'Invoices and payments',
      spec: 'approved-then-edited',
      breakdown: 'approved',
      userStories: [
        { text: 'As a customer, I want to pay an invoice by card, so that I save a transfer.' },
        { text: 'As a clerk, I want to refund a payment, so that mistakes are undone.' },
      ],
      tickets: [
        {
          title: 'Pay by card',
          status: 'In review',
          work: ['open-pull-request', 'unmerged-commit'],
        },
        { title: 'Show receipts', status: 'Ready for agent', blockedBy: ['payments.T1'] },
      ],
      questions: [
        { open: true, assignee: mara },
        { open: false, answer: 'Cards and bank transfer.', assignee: mara },
      ],
    })
    .feature('shipping', { title: 'Shipping', dependsOn: ['payments@shipped'] })
    .feature('customers', { title: 'Customer accounts', spec: 'approved' })
    .build();
  return shopAnswer('1.2.3', {
    mark: 'mark-feature-page',
    snapshot: buildProjectSnapshot({ ...project, now: NOW }),
  });
}
