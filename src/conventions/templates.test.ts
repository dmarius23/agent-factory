import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseArtifact, parseProjectConfiguration } from './index.js';
import type { ArtifactKind, ParsedArtifact } from './index.js';

/**
 * The templates that `/setup-agent-factory` ships. A file of `docs/agents/` is made of them like
 * this: a line of three hyphens, the parts of its block, a second line of three hyphens, then the
 * parts of its prose, each after an empty line.
 */
const TEMPLATES = new URL('../../skills/setup-agent-factory/templates/', import.meta.url);

function template(path: string): string {
  return readFileSync(new URL(path, TEMPLATES), 'utf8');
}

function fileMadeOf(blockParts: readonly string[], proseParts: readonly string[]): string {
  return ['---\n', ...blockParts, '---\n', ...proseParts.map((part) => `\n${part}`)].join('');
}

const JIRA = {
  name: 'jira',
  read: {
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
};
const GITHUB_ISSUES = {
  name: 'github-issues',
  read: { kind: 'github-issues', repository: 'acme/shop' },
};
const LOCAL_MARKDOWN = {
  name: 'local-markdown',
  read: { kind: 'local-markdown', folder: '.scratch' },
};
const CONFLUENCE = {
  name: 'confluence',
  read: {
    kind: 'confluence',
    site: 'example.atlassian.net',
    space: 'SHOP',
    parentPage: '1001',
    requirementsPage: '1002',
  },
};
const REPOSITORY_FILES = {
  name: 'repository-files',
  read: {
    kind: 'repository-files',
    folder: 'docs/specs',
    requirementsFile: 'docs/requirements.md',
  },
};
const ANA = { name: 'Ana Pop', trackerAccount: '712020:0a1b2c3d', gitHostAccount: 'anapop' };

describe('the templates of the Project configuration, with their example values', () => {
  it.each([
    { tracker: JIRA, specStore: CONFLUENCE },
    { tracker: JIRA, specStore: REPOSITORY_FILES },
    { tracker: GITHUB_ISSUES, specStore: CONFLUENCE },
    { tracker: GITHUB_ISSUES, specStore: REPOSITORY_FILES },
    { tracker: LOCAL_MARKDOWN, specStore: CONFLUENCE },
    { tracker: LOCAL_MARKDOWN, specStore: REPOSITORY_FILES },
  ])(
    'give the Project configuration of $tracker.name with $specStore.name, without problems',
    ({ tracker, specStore }) => {
      const parsed = parseProjectConfiguration({
        issueTracker: fileMadeOf(
          [
            template(`issue-tracker/tracker-${tracker.name}.yaml`),
            template(`issue-tracker/spec-store-${specStore.name}.yaml`),
            template('issue-tracker/code-github.yaml'),
          ],
          ['# Issue tracker\n'],
        ),
        triageLabels: fileMadeOf(
          [
            template('triage-labels/ticket-statuses.yaml'),
            template('triage-labels/question-statuses.yaml'),
          ],
          ['# Triage Labels\n'],
        ),
        agentFactory: fileMadeOf(
          [template('agent-factory/people.yaml')],
          [
            template('agent-factory/conventions.md'),
            template(`agent-factory/tracker-${tracker.name}.md`),
            template(`agent-factory/spec-store-${specStore.name}.md`),
          ],
        ),
      });

      expect(parsed).toEqual({
        configuration: {
          tracker: tracker.read,
          specStore: specStore.read,
          code: { gitHost: 'github', repository: 'acme/shop', defaultBranch: 'main' },
          ticketStatusNames: {
            'needs-triage': 'needs-triage',
            'needs-info': 'needs-info',
            'ready-for-agent': 'ready-for-agent',
            'ready-for-human': 'ready-for-human',
            wontfix: 'wontfix',
            'in-build': 'in-build',
            'in-review': 'in-review',
            done: 'done',
          },
          questionStatusNames: { open: 'Open', answered: 'Answered', closed: 'Closed' },
          specApprovers: [ANA],
          breakdownApprovers: [ANA],
          ticketMovers: [ANA, { name: 'Ion Radu', gitHostAccount: 'ionradu' }],
        },
        problems: [],
      });
    },
  );
});

function JIRA_FILES() {
  return {
    issueTracker: fileMadeOf(
      [
        template('issue-tracker/tracker-jira.yaml'),
        template('issue-tracker/spec-store-confluence.yaml'),
        template('issue-tracker/code-github.yaml'),
      ],
      [],
    ),
    triageLabels: fileMadeOf([template('triage-labels/ticket-statuses.yaml')], []),
    agentFactory: fileMadeOf([template('agent-factory/people.yaml')], []),
  };
}

describe('the optional template of the pinned version', () => {
  it('adds the version of the command-line tool to the Project configuration, without problems', () => {
    const parsed = parseProjectConfiguration({
      issueTracker: fileMadeOf(
        [
          template('issue-tracker/tracker-jira.yaml'),
          template('issue-tracker/spec-store-confluence.yaml'),
          template('issue-tracker/code-github.yaml'),
        ],
        [],
      ),
      triageLabels: fileMadeOf([template('triage-labels/ticket-statuses.yaml')], []),
      agentFactory: fileMadeOf(
        [template('agent-factory/people.yaml'), template('agent-factory/version.yaml')],
        [],
      ),
    });

    expect(parsed.problems).toEqual([]);
    expect(parsed.configuration.agentFactoryVersion).toBe('1.0.0');
  });
});

describe('the optional template of the refresh interval of the dashboard', () => {
  it('adds the interval to the Project configuration, without problems', () => {
    const parsed = parseProjectConfiguration({
      ...JIRA_FILES(),
      agentFactory: fileMadeOf(
        [template('agent-factory/people.yaml'), template('agent-factory/refresh.yaml')],
        [],
      ),
    });

    expect(parsed.problems).toEqual([]);
    expect(parsed.configuration.refreshIntervalSeconds).toBe(20);
  });
});

describe('the optional template of the place of the inventory of legacy entry points', () => {
  it.each([
    {
      specStore: 'confluence',
      read: { ...CONFLUENCE.read, inventoryPage: 'Legacy system' },
    },
    {
      specStore: 'repository-files',
      read: { ...REPOSITORY_FILES.read, inventoryFile: 'legacy/entry-points.md' },
    },
  ])('adds the place of the inventory to the $specStore Spec store, without problems', (store) => {
    const parsed = parseProjectConfiguration({
      issueTracker: fileMadeOf(
        [
          template('issue-tracker/tracker-jira.yaml'),
          template(`issue-tracker/spec-store-${store.specStore}.yaml`),
          template(`issue-tracker/legacy-inventory-${store.specStore}.yaml`),
          template('issue-tracker/code-github.yaml'),
        ],
        [],
      ),
      triageLabels: fileMadeOf([template('triage-labels/ticket-statuses.yaml')], []),
      agentFactory: fileMadeOf([template('agent-factory/people.yaml')], []),
    });

    expect(parsed.problems).toEqual([]);
    expect(parsed.configuration.specStore).toEqual(store.read);
  });
});

/** The whole artifacts that a part shows: its fenced blocks, each labelled with the kind of artifact it is. */
function exampleArtifacts(part: string): ParsedArtifact[] {
  return [...template(`agent-factory/${part}`).matchAll(/^```([a-z-]+)\n([\s\S]*?)^```$/gm)].map(
    ([, kind, text]) => parseArtifact(text ?? '', kind as ArtifactKind),
  );
}

const A_FEATURE_RECORD = ['payments'];
const A_TICKET = ['payments.T3', 'payments/S3', 'payments/S4'];
const A_QUESTION = ['payments.Q2'];
const PART_OF_A_SPEC = ['S1', 'S2', 'S3', 'S4'];
const A_REQUIREMENTS_LIST = ['REQ-11', 'REQ-12', 'REQ-13'];

/** The parts of the conventions document, each with the IDs of the artifacts it shows, block by block. */
const PARTS = [
  { part: 'conventions.md', shows: [[], ['payments.T3'], ['payments.T3'], ['payments.T3']] },
  { part: 'tracker-jira.md', shows: [A_FEATURE_RECORD, A_TICKET, A_QUESTION] },
  { part: 'tracker-github-issues.md', shows: [A_FEATURE_RECORD, A_TICKET, A_QUESTION] },
  { part: 'tracker-local-markdown.md', shows: [A_FEATURE_RECORD, A_TICKET, A_QUESTION] },
  { part: 'spec-store-confluence.md', shows: [PART_OF_A_SPEC, A_REQUIREMENTS_LIST] },
  { part: 'spec-store-repository-files.md', shows: [PART_OF_A_SPEC, A_REQUIREMENTS_LIST] },
];

/** What a part names in code formatting that is no example of an ID or of a line. */
const NAMED_IN_CODE = new Set([
  // The keys of the lines, where the line is named and not shown.
  'Feature:',
  'Depends on:',
  'Traces to:',
  'Area:',
  'Evidence:',
  'Open:',
  'Decided by:',
  'Source:',
  'Written',
  'Extracted',
  // What the framework writes.
  'Status:',
  'Blocked by:',
  '/wayfinder',
  '/to-spec',
  '/to-tickets',
  // Files, and keys of the Project configuration.
  'docs/agents/issue-tracker.md',
  'docs/agents/triage-labels.md',
  'tracker.folder',
  'spec-store.parent-page',
  'spec-store.requirements-page',
  'spec-store.folder',
  'spec-store.requirements-file',
  'spec-store.inventory-page',
  'spec-store.inventory-file',
  'feature.md',
  'payments.md',
  'issues/<number>-<title>.md',
  'questions/<number>-<title>.md',
  'issues/03-refund-card-payment.md',
]);

/** The code spans of the sentences and tables of a part, outside its fenced blocks. */
function codeSpans(part: string): string[] {
  const prose = template(`agent-factory/${part}`).replace(/^```[\s\S]*?^```$/gm, '');
  return [...prose.matchAll(/`([^`\n]+)`/g)].map(([, span]) => span ?? '');
}

/** An example in place of a form: `<short name>.T<n>` becomes `payments.T3`. */
function filledIn(form: string): string {
  return form
    .replaceAll('<short name>', 'payments')
    .replaceAll('<n>', '3')
    .replaceAll('<stage>', 'shipped')
    .replaceAll('<User story>', 'payments/S3')
    .replaceAll('<Requirement>', 'REQ-12')
    .replaceAll('<legacy entry point>', 'legacy:GET /invoices')
    .replaceAll('<name>', 'GET /invoices');
}

/** How many IDs and targets of lines are read from a text. Nothing, when a problem is found in it. */
function readFrom(text: string, kind: ArtifactKind): { ids: number; targets: number } | undefined {
  const { ids, lines, problems } = parseArtifact(text, kind);
  const targets = lines.reduce(
    (sum, line) =>
      sum +
      (line.kind === 'source' ||
      line.kind === 'area' ||
      line.kind === 'inventory-row' ||
      line.kind === 'accepted-commit' ||
      line.kind === 'evidence'
        ? 0
        : line.targets.length),
    0,
  );
  return problems.length === 0 ? { ids: ids.length, targets } : undefined;
}

const A_USER_STORY = 'S1: As a customer, I want to pay.';

/** The places where an example of an ID or of a line can stand. An example has to read in one of them. */
const PLACES_OF_AN_EXAMPLE: readonly ((example: string) => boolean)[] = [
  // The lines of a Feature record.
  (example) => readFrom(example, 'feature-record')?.ids === 1,
  (example) => (readFrom(`Feature: shop\n${example}`, 'feature-record')?.targets ?? 0) > 0,
  // The `Traces to:` line of a Ticket, and the one under a User story.
  (example) => (readFrom(`shop.T1\n\n${example}`, 'ticket')?.targets ?? 0) > 0,
  (example) => (readFrom(`${A_USER_STORY}\n${example}`, 'spec')?.targets ?? 0) > 0,
  // An ID that opens its artifact: a Ticket, a Question, a Requirement, a User story.
  (example) => readFrom(example, 'ticket')?.ids === 1,
  (example) => readFrom(example, 'question')?.ids === 1,
  (example) => readFrom(`- ${example}: A customer can pay online.`, 'requirements-list')?.ids === 1,
  (example) => readFrom(example, 'spec')?.ids === 1,
  (example) => readFrom(`${example}: As a customer, I want to pay.`, 'spec')?.ids === 1,
  // The short name of a Feature, a User story cited from outside its Spec, a legacy entry point.
  (example) => readFrom(`Feature: ${example}`, 'feature-record')?.ids === 1,
  (example) => readFrom(`shop.T1\n\nSee ${example} for the reason.`, 'ticket')?.ids === 2,
  (example) => readFrom(`${A_USER_STORY}\nTraces to: ${example}`, 'spec')?.targets === 1,
];

describe('the conventions document and the Area', () => {
  const conventions = template('agent-factory/conventions.md');

  it('tells the agent that writes a Spec to add the Area line, and shows one that reads', () => {
    const areas = exampleArtifacts('conventions.md')
      .flatMap((example) => example.lines)
      .flatMap((line) => (line.kind === 'area' ? [line.patterns.map(({ value }) => value)] : []));

    expect(conventions).toMatch(/The agent that writes a Spec adds an `Area:` line/);
    expect(areas).toEqual([['src/payments/**', 'db/migrations/*payment*']]);
  });
});

describe('the template of the drift file', () => {
  it('reads without problems and carries the baseline, the ignored paths and the default exempt types', () => {
    const parsed = parseProjectConfiguration({
      ...JIRA_FILES(),
      drift: fileMadeOf([template('drift/drift.yaml')], [template('drift/drift.md')]),
    });

    expect(parsed.problems).toEqual([]);
    expect(parsed.configuration.drift).toEqual({
      since: '4f2a9c1d8e7b6a5f4e3d2c1b0a9f8e7d6c5b4a39',
      exemptTypes: ['chore', 'ci', 'build', 'style'],
      ignoredPaths: [
        'docs/**',
        'docs/agents/**',
        '.agents/**',
        '.claude/**',
        '.github/**',
        'package.json',
        'package-lock.json',
      ],
      acceptedCommitsFile: 'docs/agents/accepted-commits.md',
    });
  });

  it('explains the rules below the block', () => {
    const prose = template('drift/drift.md');

    expect(prose).toContain('# Drift checks');
    expect(prose).toContain('Drift since');
    expect(prose).toContain('accepted-commits');
  });
});

describe('the conventions document', () => {
  it('has a part that is the same for all, one per Tracker and one per Spec store', () => {
    const parts = readdirSync(new URL('agent-factory/', TEMPLATES))
      .filter((name) => name.endsWith('.md'))
      .sort();

    expect(parts).toEqual([
      'conventions.md',
      'spec-store-confluence.md',
      'spec-store-repository-files.md',
      'tracker-github-issues.md',
      'tracker-jira.md',
      'tracker-local-markdown.md',
    ]);
  });

  it.each(PARTS)('shows in $part whole artifacts with the IDs $shows', ({ part, shows }) => {
    const ids = exampleArtifacts(part).map((example) => example.ids.map((id) => id.id));

    expect(ids).toEqual(shows);
  });

  it.each(PARTS)('shows in $part only whole artifacts that parse without problems', ({ part }) => {
    const problems = exampleArtifacts(part).flatMap((example) => example.problems);

    expect(problems).toEqual([]);
  });

  it.each(['spec-store-confluence.md', 'spec-store-repository-files.md'])(
    'shows in %s how a removed User story keeps its line',
    (part) => {
      const removed = exampleArtifacts(part)
        .flatMap((example) => example.ids)
        .filter((id) => id.kind === 'user-story' && id.removed)
        .map((id) => id.id);

      expect(removed).toEqual(['S4']);
    },
  );

  it.each(['spec-store-confluence.md', 'spec-store-repository-files.md'])(
    'says in %s that the Source row of a Spec starts with Written or Extracted, and shows an example that reads',
    (part) => {
      const prose = template(`agent-factory/${part}`).replace(/^```[\s\S]*?^```$/gm, '');
      const sources = exampleArtifacts(part)
        .flatMap((example) => example.lines)
        .filter((line) => line.kind === 'source')
        .map(({ origin }) => origin);

      expect(prose).toContain('The Source row of a Spec starts with `Written` or `Extracted`');
      expect(sources).toEqual(['extracted']);
    },
  );

  it.each(PARTS)(
    'holds in the sentences and tables of $part only examples and forms that parse without problems',
    ({ part }) => {
      const notRead = codeSpans(part)
        .filter((span) => !NAMED_IN_CODE.has(span))
        .filter((span) => !PLACES_OF_AN_EXAMPLE.some((readsIn) => readsIn(filledIn(span))));

      expect(notRead).toEqual([]);
    },
  );
});
