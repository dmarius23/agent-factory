import { describe, expect, it } from 'vitest';
import { parseArtifact, type ArtifactKind, type ProblemCode } from './index.js';

describe('Ticket IDs cited in commit messages, branch names and pull request titles', () => {
  it('returns a Ticket ID with its Feature, its number and its place', () => {
    const parsed = parseArtifact(
      'feat(parser): find Ticket IDs in commit text\n\nconventions.T1',
      'commit-message',
    );

    expect(parsed.ids).toEqual([
      {
        kind: 'ticket',
        id: 'conventions.T1',
        feature: 'conventions',
        number: 1,
        place: { line: 3, column: 1, length: 14 },
      },
    ]);
    expect(parsed.lines).toEqual([]);
    expect(parsed.problems).toEqual([]);
  });

  const found: { name: string; kind: ArtifactKind; text: string; ids: string[] }[] = [
    {
      name: 'an ID in the subject of a commit message',
      kind: 'commit-message',
      text: 'payments.T3: round the invoice total',
      ids: ['payments.T3'],
    },
    {
      name: 'an ID in brackets',
      kind: 'commit-message',
      text: 'fix: round the invoice total (payments.T3)',
      ids: ['payments.T3'],
    },
    {
      name: 'an ID at the end of a sentence',
      kind: 'commit-message',
      text: 'Round the invoice total.\n\nThis finishes payments.T3.',
      ids: ['payments.T3'],
    },
    {
      name: 'several IDs in one commit message, in the order they are written',
      kind: 'commit-message',
      text: 'feat: share the rounding rule\n\npayments.T3, customers.T12 and extract-spec.T2',
      ids: ['payments.T3', 'customers.T12', 'extract-spec.T2'],
    },
    {
      name: 'the same ID cited twice',
      kind: 'commit-message',
      text: 'payments.T3: round the total\n\nCloses payments.T3',
      ids: ['payments.T3', 'payments.T3'],
    },
    {
      name: 'a Feature whose short name has digits and hyphens',
      kind: 'commit-message',
      text: 'feat: export (billing-v2.T7)',
      ids: ['billing-v2.T7'],
    },
    {
      name: 'a Feature whose short name has 40 characters',
      kind: 'commit-message',
      text: 'fix: rounding (aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.T3)',
      ids: ['aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.T3'],
    },
    {
      name: 'a number written with leading zeros',
      kind: 'commit-message',
      text: 'fix: rounding (payments.T03)',
      ids: ['payments.T3'],
    },
    {
      name: 'an ID that opens a branch name',
      kind: 'branch-name',
      text: 'conventions.T1-package-skeleton',
      ids: ['conventions.T1'],
    },
    {
      name: 'an ID after a slash in a branch name',
      kind: 'branch-name',
      text: 'feature/payments.T3-rounding',
      ids: ['payments.T3'],
    },
    {
      name: 'two IDs in a branch name',
      kind: 'branch-name',
      text: 'payments.T3_customers.T12',
      ids: ['payments.T3', 'customers.T12'],
    },
    {
      name: 'an ID in a pull request title',
      kind: 'pull-request-title',
      text: 'payments.T3 Round the invoice total',
      ids: ['payments.T3'],
    },
    {
      name: 'two IDs in a pull request title',
      kind: 'pull-request-title',
      text: 'Round the invoice total (payments.T3, payments.T4)',
      ids: ['payments.T3', 'payments.T4'],
    },
  ];

  it.each(found)('finds $name', ({ kind, text, ids }) => {
    const parsed = parseArtifact(text, kind);

    expect(parsed.ids.map((ticket) => ticket.id)).toEqual(ids);
    expect(parsed.problems).toEqual([]);
  });

  const otherText: { name: string; kind: ArtifactKind; text: string }[] = [
    { name: 'a Jira key', kind: 'commit-message', text: 'fix: rounding (AF-31)' },
    { name: 'a GitHub issue number', kind: 'commit-message', text: 'fix: rounding (#42)' },
    { name: 'a Jira key in a branch name', kind: 'branch-name', text: 'AF-31-rounding' },
    {
      name: 'a GitHub issue number in a pull request title',
      kind: 'pull-request-title',
      text: 'Rounding, closes #42',
    },
    { name: 'a User story reference', kind: 'commit-message', text: 'docs: explain payments/S3' },
    { name: 'a Question ID', kind: 'commit-message', text: 'docs: answer payments.Q2' },
    { name: 'a Requirement ID', kind: 'commit-message', text: 'docs: cover REQ-12' },
    {
      name: 'a file name',
      kind: 'commit-message',
      text: 'chore: update package.json and vitest.config.ts',
    },
    { name: 'a path such as src/T1.ts', kind: 'commit-message', text: 'refactor: edit src/T1.ts' },
    { name: 'a version number', kind: 'commit-message', text: 'chore: release v1.2.3' },
    { name: 'a branch prefix and a number', kind: 'branch-name', text: 'feature/T3-rounding' },
    { name: 'a product name such as model-T5', kind: 'commit-message', text: 'chore: try model-T5' },
    { name: 'the last part of a dotted name', kind: 'commit-message', text: 'docs: see payments.v2.T3' },
    { name: 'the end of a word with other letters', kind: 'commit-message', text: 'docs: münchen.T3' },
    {
      name: 'a number too long to be a Ticket number',
      kind: 'commit-message',
      text: 'docs: payments.T99999999999999999999999',
    },
    { name: 'text without any ID', kind: 'commit-message', text: 'Initial commit' },
    { name: 'empty text', kind: 'branch-name', text: '' },
  ];

  it.each(otherText)('does not take $name for a Ticket ID', ({ kind, text }) => {
    const parsed = parseArtifact(text, kind);

    expect(parsed.ids).toEqual([]);
    expect(parsed.problems).toEqual([]);
  });

  const nearMisses: {
    name: string;
    kind: ArtifactKind;
    text: string;
    code: ProblemCode;
    message: string;
    place: { line: number; column: number; length: number };
  }[] = [
    {
      name: 'a lower-case t',
      kind: 'commit-message',
      text: 'fix: rounding\n\nSee payments.t3 for details',
      code: 'ticket-id-lower-case-t',
      message: '"payments.t3" looks like a Ticket ID, but the T is lower-case. Write it as "payments.T3".',
      place: { line: 3, column: 5, length: 11 },
    },
    {
      name: 'capital letters in the short name of the Feature',
      kind: 'pull-request-title',
      text: 'Payments.T3 Round the invoice total',
      code: 'ticket-id-capital-in-feature',
      message:
        '"Payments.T3" looks like a Ticket ID, but the short name of the Feature has capital letters. Write it as "payments.T3".',
      place: { line: 1, column: 1, length: 11 },
    },
    {
      name: 'the number zero',
      kind: 'branch-name',
      text: 'feature/payments.T0-rounding',
      code: 'ticket-id-number-zero',
      message:
        '"payments.T0" looks like a Ticket ID, but Tickets are numbered from 1. Cite the Ticket by its own number.',
      place: { line: 1, column: 9, length: 11 },
    },
    {
      name: 'a short name of more than 40 characters',
      kind: 'commit-message',
      text: 'fix: rounding (aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.T3)',
      code: 'ticket-id-feature-too-long',
      message:
        '"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.T3" looks like a Ticket ID, but the short name of a Feature has at most 40 characters. Cite the Feature by its short name.',
      place: { line: 1, column: 16, length: 44 },
    },
  ];

  it.each(nearMisses)('reports $name as a near miss', ({ kind, text, code, message, place }) => {
    const parsed = parseArtifact(text, kind);

    expect(parsed.ids).toEqual([]);
    expect(parsed.problems).toEqual([{ code, severity: 'warning', message, place }]);
  });

  it('reports each thing that is wrong with a near miss', () => {
    const parsed = parseArtifact('docs: see Payments.t3', 'commit-message');

    expect(parsed.ids).toEqual([]);
    expect(parsed.problems.map((problem) => [problem.code, problem.place])).toEqual([
      ['ticket-id-lower-case-t', { line: 1, column: 11, length: 11 }],
      ['ticket-id-capital-in-feature', { line: 1, column: 11, length: 11 }],
    ]);
  });

  it('returns the IDs and the near misses of one text side by side', () => {
    const parsed = parseArtifact(
      'feat: share the rounding rule\n\npayments.T3 and customers.t12',
      'commit-message',
    );

    expect(parsed.ids.map((ticket) => ticket.id)).toEqual(['payments.T3']);
    expect(parsed.problems.map((problem) => [problem.code, problem.place])).toEqual([
      ['ticket-id-lower-case-t', { line: 3, column: 17, length: 13 }],
    ]);
  });
});
