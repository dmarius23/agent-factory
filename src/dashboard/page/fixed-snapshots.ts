import { buildProjectSnapshot, inventProject, sampleProject } from '../../core/index.js';
import type { ProjectSnapshot } from '../../core/index.js';
import type { ConfigurationProblem, ProjectConfiguration } from '../../conventions/index.js';
import type { ApprovalAnswer } from '../operations/approval.js';
import type { SpecAnswer } from '../operations/spec.js';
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
    load: { state: 'read' },
    ...more,
  };
}

/** The operations of the local program, answered from memory, with a record of what the page asked. */
export function fakeApi(
  answers: SnapshotAnswer[] = [shopAnswer()],
  specs: Record<string, SpecAnswer> = {},
  /** What the store says to an approval, by the Feature. Without it, the store records it. */
  approvals: (call: string) => ApprovalAnswer | undefined = () => undefined,
  /** Who the person is signed in as. */
  session: SessionAnswer = sessionAnswer(),
) {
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
      return Promise.resolve(session);
    },
    approve: (feature, subject) => {
      const call = `approve ${subject} ${feature}`;
      calls.push(call);
      return Promise.resolve(
        approvals(call) ?? {
          ok: true,
          feature,
          subject,
          verdict: 'approve',
          recordedIn: 'Jira at example.atlassian.net, on the Epic SHOP-1',
          as: 'ana@example.com',
        },
      );
    },
    requestChanges: (feature, comment) => {
      const call = `request-changes ${feature} ${comment}`;
      calls.push(call);
      return Promise.resolve(
        approvals(call) ?? {
          ok: true,
          feature,
          subject: 'spec',
          verdict: 'request-changes',
          recordedIn: 'Jira at example.atlassian.net, on the Epic SHOP-1',
          as: 'ana@example.com',
        },
      );
    },
    spec: (name) => {
      calls.push(`spec ${name}`);
      return Promise.resolve(
        specs[name] ?? { ok: false, status: 404, error: `No Spec for ${name}.` },
      );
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

/**
 * An invented shop for the Traceability view: `payments` has a full chain (REQ-1, payments/S1,
 * payments.T1, a commit and a pull request), a User story without a Ticket (S2), a User story that
 * names an unknown Requirement (S3), and a Ticket that traces to an unknown User story (T2). One
 * commit cites a Ticket that does not exist and one cites none.
 */
export function traceSnapshot(): ProjectSnapshot {
  return buildProjectSnapshot({
    ...inventProject()
      .requirements('REQ-1', 'REQ-2')
      .feature('payments', {
        title: 'Invoices and payments',
        spec: 'approved',
        breakdown: 'approved',
        userStories: [{ tracesTo: 'REQ-1' }, { tracesTo: 'REQ-2' }, { tracesTo: 'REQ-9' }],
        tickets: [
          {
            title: 'Issue invoices',
            tracesTo: 'payments/S1',
            work: ['commit-on-default-branch', 'open-pull-request'],
          },
          { title: 'Take card payments', tracesTo: 'payments/S7' },
        ],
      })
      .feature('customers', { title: 'Customer accounts', spec: 'approved' })
      .commit({
        id: '9f8e7d6c5b4a',
        message: 'payments.T9 Mystery change',
        paths: ['src/payments/a.ts'],
      })
      .commit({ id: '1111111aaaa', message: 'Tidy imports', paths: ['src/customers/b.ts'] })
      .build(),
    now: NOW,
  });
}

/** The Snapshot answer for `traceSnapshot`. */
export function traceAnswer(): Extract<SnapshotAnswer, { ok: true }> {
  return shopAnswer('1.2.3', { snapshot: traceSnapshot(), mark: 'mark-trace' });
}

/**
 * An invented shop for the drift views: `basket` has a drift finding (a commit that cites no
 * Ticket) and two accepted commits, one with a Ticket and one with a reason; `payments` has one
 * accepted commit; `customers` has neither.
 */
export function driftAnswer(): Extract<SnapshotAnswer, { ok: true }> {
  const project = inventProject()
    .feature('customers', {
      title: 'Customer accounts',
      spec: 'approved',
      area: 'src/customers/**',
    })
    .feature('payments', {
      title: 'Invoices and payments',
      spec: 'approved',
      area: 'src/payments/**',
      tickets: [{ title: 'Pay by card' }],
    })
    .feature('basket', {
      title: 'Shopping basket',
      spec: 'approved',
      area: 'src/basket/**',
      tickets: [{ title: 'Add to basket' }],
    })
    .commit({
      id: 'aaaaaaa1111',
      message: 'Tweak the basket total',
      paths: ['src/basket/total.ts', 'src/basket/tax.ts', 'README.md'],
      author: 'Ion Radu',
      date: '2026-12-10T08:00:00Z',
    })
    .commit({
      id: 'bbbbbbb2222',
      message: 'Round basket prices',
      paths: ['src/basket/round.ts'],
      author: 'Mara Dan',
      date: '2026-12-09T09:30:00Z',
    })
    .commit({
      id: 'ccccccc3333',
      message: 'Fix a label of the basket',
      paths: ['src/basket/label.ts'],
      author: 'Ana Pop',
      date: '2026-12-08T10:00:00Z',
    })
    .commit({
      id: 'ddddddd4444',
      message: 'Rename a payment helper',
      paths: ['src/payments/names.ts'],
      author: 'Ion Radu',
      date: '2026-12-07T11:00:00Z',
    })
    .acceptedCommits(
      'bbbbbbb basket.T1\nccccccc none: Typo in a label, no Ticket needed\nddddddd none: Rename only\n',
    )
    .build();
  return shopAnswer('1.2.3', {
    mark: 'mark-drift',
    snapshot: buildProjectSnapshot({ ...project, now: NOW }),
  });
}

/** A project whose drift file is missing: drift is not set up, so no Feature carries a mark. */
export function driftNotSetUpAnswer(): Extract<SnapshotAnswer, { ok: true }> {
  const project = inventProject()
    .feature('basket', { title: 'Shopping basket', spec: 'approved', area: 'src/basket/**' })
    .driftNotSetUp()
    .build();
  return shopAnswer('1.2.3', {
    mark: 'mark-drift-off',
    driftSetUp: false,
    snapshot: buildProjectSnapshot({ ...project, now: NOW }),
  });
}

/**
 * An invented shop for approving: `payments` has a Spec awaiting approval that was edited since its
 * approval (version 1 approved, version 2 current), `customers` a Spec awaiting its first approval,
 * `basket` a breakdown awaiting approval with a User story that no Ticket covers, `shipping` a Spec
 * that is only written. Jira is the Tracker; Ana Pop (`ana@example.com`) approves Specs and breakdowns.
 */
export function approvalAnswer(
  configuration: Partial<ProjectConfiguration> = {},
): Extract<SnapshotAnswer, { ok: true }> {
  const project = inventProject()
    .feature('payments', { title: 'Invoices and payments', spec: 'approved-then-edited' })
    .feature('customers', { title: 'Customer accounts', spec: 'submitted' })
    .feature('basket', {
      title: 'Basket',
      spec: 'approved',
      userStories: [
        { text: 'As a customer, I want to add an item, so that I can buy it.' },
        { text: 'As a customer, I want to remove an item, so that I can change my mind.' },
      ],
      tickets: [{ title: 'Add an item', status: 'Ready for agent', tracesTo: 'basket/S1' }],
    })
    .feature('shipping', { title: 'Shipping', spec: 'written' })
    .build();
  return shopAnswer('1.2.3', {
    mark: 'mark-approval',
    snapshot: buildProjectSnapshot({ ...project, now: NOW }),
    configuration: {
      tracker: {
        kind: 'jira',
        site: 'example.atlassian.net',
        project: 'SHOP',
        epicStatuses: {
          specAwaitingApproval: 'Spec awaiting approval',
          specApproved: 'Breakdown awaiting approval',
          breakdownApproved: 'Ready',
          dropped: 'Dropped',
        },
      },
      code: { gitHost: 'github', repository: 'acme/shop', defaultBranch: 'main' },
      specApprovers: [
        { name: 'Ana Pop', trackerAccount: 'ana@example.com', gitHostAccount: 'ana-pop' },
      ],
      breakdownApprovers: [
        { name: 'Ana Pop', trackerAccount: 'ana@example.com', gitHostAccount: 'ana-pop' },
      ],
      ...configuration,
    },
  });
}

const EXTRACTED_FROM =
  'Extracted from legacy-billing@4f2a9c1 (src/Invoices, src/Jobs); docs/billing.md';

/**
 * An invented shop with an inventory of legacy entry points, for the views of the legacy coverage:
 * `payments` has a gap (`GET /gap`), a covered entry point and a retired one; `customers` was
 * written and has no entry point (Not applicable); `billing` was extracted and has none (Unknown),
 * with a User story that waits for a Question and one that a Question settled. `GET /orphans`
 * belongs to no Feature. With `provisional` nobody has confirmed the inventory.
 */
export function coverageSnapshot(provisional = false): ProjectSnapshot {
  const builder = inventProject()
    .requirements('REQ-1')
    .feature('payments', {
      title: 'Invoices and payments',
      spec: 'approved',
      userStories: [{ tracesTo: 'legacy:GET /invoices' }],
    })
    .feature('customers', {
      title: 'Customer accounts',
      spec: 'approved',
      userStories: [{ tracesTo: 'REQ-1' }],
    })
    .feature('billing', {
      title: 'Billing runs',
      spec: 'approved',
      source: EXTRACTED_FROM,
      userStories: [
        {
          text: 'As a clerk, I want invoice numbers in sequence.',
          evidence: 'src/Invoices/Numbering.cs; docs/billing.md#Numbering',
          open: 'billing.Q1',
        },
        {
          text: 'As a clerk, I want amounts rounded.',
          evidence: 'src/Invoices/Rounding.cs',
          decidedBy: 'billing.Q2',
        },
      ],
      questions: [{ open: true }, { open: false, answer: 'Round half up.' }],
    })
    .inventory(
      { name: 'GET /invoices', feature: 'payments' },
      { name: 'GET /gap', feature: 'payments', where: 'src/Gap.cs' },
      { name: 'POST /refunds', feature: 'payments', retired: 'Replaced by the portal' },
      { name: 'GET /orphans' },
    );
  return buildProjectSnapshot({
    ...(provisional ? builder.unconfirmedInventory() : builder).build(),
    now: NOW,
  });
}

/** The Snapshot answer for `coverageSnapshot`. */
export function coverageAnswer(provisional = false): Extract<SnapshotAnswer, { ok: true }> {
  return shopAnswer('1.2.3', {
    snapshot: coverageSnapshot(provisional),
    mark: provisional ? 'mark-coverage-provisional' : 'mark-coverage',
  });
}
