import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';
import type { InventedFeature, InventedProject, InventedUserStory } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');
const EXTRACTED = 'Extracted from legacy-billing@4f2a9c1 (src/Invoices)';
const SPEC_LINK = 'https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/2001';

function problemsOf(project: InventedProject) {
  return buildProjectSnapshot({ ...project, now }).problems;
}

/** A shop whose Feature `billing` has one User story, a Question open and one answered, and `customers` has an open Question. */
function billing(
  userStory: InventedUserStory,
  options: Pick<InventedFeature, 'source'> = { source: EXTRACTED },
): InventedProject {
  return inventProject()
    .requirements('REQ-1')
    .feature('billing', {
      spec: 'written',
      ...options,
      userStories: [userStory],
      questions: [{ open: true }, { open: false }],
    })
    .feature('customers', { questions: [{ open: true }] })
    .build();
}

describe('a User story of an extracted Spec with neither Evidence nor a trace to a Requirement', () => {
  it('is a warning that says how to fix it', () => {
    expect(problemsOf(billing({}))).toEqual([
      {
        code: 'extracted-user-story-without-evidence',
        severity: 'warning',
        artifact: 'billing/S1',
        message:
          'billing/S1 is in an extracted Spec and has neither an "Evidence:" line nor a "Traces to:" line that names a Requirement. Add "Evidence: <file or section>" under the User story, naming where it came from, or trace it to the Requirement it adds.',
        link: SPEC_LINK,
      },
    ]);
  });

  it.each([
    { has: 'an Evidence line', userStory: { evidence: 'src/Invoices/Numbering.cs' } },
    { has: 'a trace to a Requirement', userStory: { tracesTo: 'REQ-1' } },
  ] satisfies { has: string; userStory: InventedUserStory }[])(
    'is not reported when it has $has',
    ({ userStory }) => {
      expect(problemsOf(billing(userStory))).toEqual([]);
    },
  );

  it('is reported when its only trace is to a legacy entry point', () => {
    expect(problemsOf(billing({ tracesTo: 'legacy:GET /invoices' }))).toMatchObject([
      { code: 'extracted-user-story-without-evidence' },
    ]);
  });

  it('is not reported in a written Spec', () => {
    expect(problemsOf(billing({}, { source: 'Written. By the product owner.' }))).toEqual([]);
  });
});

describe.each([
  { key: 'Open', field: 'open' },
  { key: 'Decided by', field: 'decidedBy' },
] as const)('a "$key:" line under a User story', ({ key, field }) => {
  const evidence = 'src/Invoices/Numbering.cs';

  it('names a Question that does not exist: an error', () => {
    expect(problemsOf(billing({ evidence, [field]: 'billing.Q9' }))).toEqual([
      {
        code: 'user-story-names-unknown-question',
        severity: 'error',
        artifact: 'billing/S1',
        message: `billing/S1 names billing.Q9 in its "${key}:" line, and the Tracker has no such Question. Correct the Question ID, or raise the Question in the Tracker.`,
        link: SPEC_LINK,
      },
    ]);
  });

  it('names a Question of another Feature: an error', () => {
    expect(problemsOf(billing({ evidence, [field]: 'customers.Q1' }))).toEqual([
      {
        code: 'user-story-names-question-of-another-feature',
        severity: 'error',
        artifact: 'billing/S1',
        message: `billing/S1 names customers.Q1 in its "${key}:" line, a Question of another Feature. Name a Question of billing, or move the User story to the Spec of customers.`,
        link: SPEC_LINK,
      },
    ]);
  });

  it('names a Question that is open: no problem', () => {
    expect(problemsOf(billing({ evidence, [field]: 'billing.Q1' }))).toEqual([]);
  });

  it('is read in a written Spec as well', () => {
    expect(
      problemsOf(billing({ [field]: 'billing.Q9' }, { source: 'Written. By the product owner.' })),
    ).toMatchObject([{ code: 'user-story-names-unknown-question', severity: 'error' }]);
  });
});

describe('an "Open:" line that names a Question that is answered', () => {
  it('is a warning that says to replace it with "Decided by:"', () => {
    expect(problemsOf(billing({ evidence: 'src/Jobs', open: 'billing.Q2' }))).toEqual([
      {
        code: 'user-story-open-on-answered-question',
        severity: 'warning',
        artifact: 'billing/S1',
        message:
          'billing/S1 is still open on billing.Q2, which is answered. Update the User story to the answer and replace its "Open:" line with "Decided by: billing.Q2".',
        link: SPEC_LINK,
      },
    ]);
  });

  it('is not reported for a "Decided by:" line that names an answered Question', () => {
    expect(problemsOf(billing({ evidence: 'src/Jobs', decidedBy: 'billing.Q2' }))).toEqual([]);
  });
});

describe('the checks on the Questions of a User story when the Tracker could not be read', () => {
  it.each([
    ['names a Question that is unknown', { evidence: 'src/Jobs', open: 'billing.Q9' }],
    ['is open on a Question that is answered', { evidence: 'src/Jobs', open: 'billing.Q2' }],
  ] satisfies [string, InventedUserStory][])(
    'guess no problem for a User story that %s',
    (_what, userStory) => {
      const project = billing(userStory);
      const { problems } = buildProjectSnapshot({
        ...project,
        sources: {
          ...project.sources,
          unreadable: [{ source: 'tracker', reason: 'The Tracker was down.' }],
        },
        now,
      });

      expect(problems.map(({ code }) => code)).toEqual([]);
    },
  );
});
