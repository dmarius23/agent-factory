import { describe, expect, it } from 'vitest';
import { parseArtifact, type ArtifactKind } from './index.js';

describe('Ticket IDs cited in commit text', () => {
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
      name: 'a number written with leading zeros',
      kind: 'commit-message',
      text: 'fix: rounding (payments.T03)',
      ids: ['payments.T3'],
    },
    {
      name: 'a Feature whose short name has 40 characters',
      kind: 'commit-message',
      text: 'fix: rounding (aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.T3)',
      ids: ['aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.T3'],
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

    expect(parsed.ids.map((id) => id.id)).toEqual(ids);
    expect(parsed.problems).toEqual([]);
  });

  const notTicketIds: { name: string; kind: ArtifactKind; text: string }[] = [
    { name: 'a Jira key', kind: 'commit-message', text: 'fix: rounding (AF-31)' },
    { name: 'a GitHub issue number', kind: 'commit-message', text: 'fix: rounding (#42)' },
    { name: 'a Jira key in a branch name', kind: 'branch-name', text: 'AF-31-rounding' },
    { name: 'a GitHub issue number in a pull request title', kind: 'pull-request-title', text: 'Rounding, closes #42' },
    { name: 'a User story reference', kind: 'commit-message', text: 'docs: explain payments/S3' },
    { name: 'a Question ID', kind: 'commit-message', text: 'docs: answer payments.Q2' },
    { name: 'a Requirement ID', kind: 'commit-message', text: 'docs: cover REQ-12' },
    { name: 'a file name', kind: 'commit-message', text: 'chore: update package.json and vitest.config.ts' },
    { name: 'a version number', kind: 'commit-message', text: 'chore: release v1.2.3' },
    { name: 'a model name such as GPT-T5', kind: 'commit-message', text: 'chore: try GPT-T5 for the summary' },
    { name: 'a word, a hyphen and t3', kind: 'branch-name', text: 'migrate-step-t3' },
    { name: 'a file name such as Notes.t3', kind: 'commit-message', text: 'docs: add Notes.t3' },
    { name: 'text without any ID', kind: 'commit-message', text: 'Initial commit' },
    { name: 'empty text', kind: 'branch-name', text: '' },
  ];

  it.each(notTicketIds)('does not take $name for a Ticket ID', ({ kind, text }) => {
    const parsed = parseArtifact(text, kind);

    expect(parsed.ids).toEqual([]);
    expect(parsed.problems).toEqual([]);
  });

  it('reports a Ticket ID written with a lower-case t, with its place and how to fix it', () => {
    const parsed = parseArtifact('fix: rounding\n\nSee payments.t3 for details', 'commit-message');

    expect(parsed.ids).toEqual([]);
    expect(parsed.problems).toEqual([
      {
        code: 'ticket-id-lower-case-t',
        severity: 'warning',
        message:
          '"payments.t3" looks like a Ticket ID, but the T is lower-case. Write it as "payments.T3".',
        place: { line: 3, column: 5, length: 11 },
      },
    ]);
  });

  const nearMisses: {
    name: string;
    kind: ArtifactKind;
    text: string;
    code: string;
    written: string;
    message: string;
  }[] = [
    {
      name: 'capital letters in the short name of the Feature',
      kind: 'pull-request-title',
      text: 'Payments.T3 Round the invoice total',
      code: 'ticket-id-capital-in-feature',
      written: 'Payments.T3',
      message:
        '"Payments.T3" looks like a Ticket ID, but the short name of the Feature has capital letters. Write it as "payments.T3".',
    },
    {
      name: 'a slash in place of the dot',
      kind: 'branch-name',
      text: 'payments/T3-rounding',
      code: 'ticket-id-wrong-separator',
      written: 'payments/T3',
      message:
        '"payments/T3" looks like a Ticket ID, but the short name and the number are joined by "/" and not by a dot. Write it as "payments.T3".',
    },
    {
      name: 'a hyphen in place of the dot',
      kind: 'branch-name',
      text: 'extract-spec-T2-skill',
      code: 'ticket-id-wrong-separator',
      written: 'extract-spec-T2',
      message:
        '"extract-spec-T2" looks like a Ticket ID, but the short name and the number are joined by "-" and not by a dot. Write it as "extract-spec.T2".',
    },
    {
      name: 'an underscore in place of the dot',
      kind: 'commit-message',
      text: 'fix: rounding (payments_T3)',
      code: 'ticket-id-wrong-separator',
      written: 'payments_T3',
      message:
        '"payments_T3" looks like a Ticket ID, but the short name and the number are joined by "_" and not by a dot. Write it as "payments.T3".',
    },
    {
      name: 'a colon in place of the dot',
      kind: 'commit-message',
      text: 'fix: rounding (payments:T3)',
      code: 'ticket-id-wrong-separator',
      written: 'payments:T3',
      message:
        '"payments:T3" looks like a Ticket ID, but the short name and the number are joined by ":" and not by a dot. Write it as "payments.T3".',
    },
    {
      name: 'the number zero',
      kind: 'commit-message',
      text: 'fix: rounding (payments.T0)',
      code: 'ticket-id-number-zero',
      written: 'payments.T0',
      message:
        '"payments.T0" looks like a Ticket ID, but Tickets are numbered from 1. Cite the Ticket by its own number.',
    },
    {
      name: 'a short name of more than 40 characters',
      kind: 'commit-message',
      text: 'fix: rounding (aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.T3)',
      code: 'ticket-id-feature-too-long',
      written: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.T3',
      message:
        '"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.T3" looks like a Ticket ID, but the short name of a Feature has at most 40 characters. Cite the Feature by its short name.',
    },
  ];

  it.each(nearMisses)('reports $name as a near miss', ({ kind, text, code, written, message }) => {
    const parsed = parseArtifact(text, kind);

    expect(parsed.ids).toEqual([]);
    expect(parsed.problems).toEqual([
      {
        code,
        severity: 'warning',
        message,
        place: { line: 1, column: text.indexOf(written) + 1, length: written.length },
      },
    ]);
  });

  it('returns the IDs and the near misses of one text side by side', () => {
    const parsed = parseArtifact(
      'feat: share the rounding rule\n\npayments.T3 and customers.t12',
      'commit-message',
    );

    expect(parsed.ids.map((id) => id.id)).toEqual(['payments.T3']);
    expect(parsed.problems.map((problem) => [problem.code, problem.place])).toEqual([
      ['ticket-id-lower-case-t', { line: 3, column: 17, length: 13 }],
    ]);
  });
});

