import { describe, expect, it } from 'vitest';
import { parseArtifact } from './index.js';
import type { ArtifactKind } from './index.js';

describe('the User stories of a Spec', () => {
  it('returns each User story with its number and text, from list items and paragraphs', () => {
    const spec = [
      '## User stories',
      '',
      '1. S1: As a customer, I want to pay an invoice by card, so that I need no bank transfer.',
      '2. S2: As a customer, I want a receipt.',
      '',
      'S3: As an accountant, I want to refund an invoice.',
      '',
      '- S10: As an auditor, I want to see who refunded what.',
    ].join('\n');

    const parsed = parseArtifact(spec, 'spec');

    expect(parsed.ids).toEqual([
      {
        kind: 'user-story',
        id: 'S1',
        number: 1,
        text: 'As a customer, I want to pay an invoice by card, so that I need no bank transfer.',
        removed: false,
        place: { line: 3, column: 4, length: 2 },
      },
      {
        kind: 'user-story',
        id: 'S2',
        number: 2,
        text: 'As a customer, I want a receipt.',
        removed: false,
        place: { line: 4, column: 4, length: 2 },
      },
      {
        kind: 'user-story',
        id: 'S3',
        number: 3,
        text: 'As an accountant, I want to refund an invoice.',
        removed: false,
        place: { line: 6, column: 1, length: 2 },
      },
      {
        kind: 'user-story',
        id: 'S10',
        number: 10,
        text: 'As an auditor, I want to see who refunded what.',
        removed: false,
        place: { line: 8, column: 3, length: 3 },
      },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  it('returns a removed User story, so that its number stays taken', () => {
    const parsed = parseArtifact('3. S3: As a customer, I want a receipt.\n4. S4: (removed)\n', 'spec');

    expect(parsed.ids).toEqual([
      expect.objectContaining({ id: 'S3', removed: false }),
      {
        kind: 'user-story',
        id: 'S4',
        number: 4,
        text: '(removed)',
        removed: true,
        place: { line: 2, column: 4, length: 2 },
      },
    ]);
  });

  it('reads a number with leading zeros as the same number', () => {
    const parsed = parseArtifact('* S007: As a customer, I want a receipt.', 'spec');

    expect(parsed.ids).toEqual([
      {
        kind: 'user-story',
        id: 'S7',
        number: 7,
        text: 'As a customer, I want a receipt.',
        removed: false,
        place: { line: 1, column: 3, length: 4 },
      },
    ]);
  });

  const linesThatAreNoUserStory: { name: string; line: string }[] = [
    { name: 'a story number in the middle of a sentence', line: 'As agreed in S3: no refunds.' },
    { name: 'a story number without a colon', line: 'S3 is the refund story.' },
    { name: 'a lower-case s', line: 's3: As a customer, I want a receipt.' },
    { name: 'the number zero', line: 'S0: As a customer, I want a receipt.' },
    { name: 'a longer word that ends like a story number', line: 'XS3: extra small, third size.' },
    { name: 'a heading', line: '## S3: Refunds' },
  ];

  it.each(linesThatAreNoUserStory)('does not read $name as a User story', ({ line }) => {
    const parsed = parseArtifact(`Some text.\n\n${line}\n`, 'spec');

    expect(parsed.ids).toEqual([]);
    expect(parsed.problems).toEqual([]);
  });
});

describe('a User story cited from outside its Spec', () => {
  it('returns each reference with the Feature and the number of the User story', () => {
    const parsed = parseArtifact(
      'payments.T3\nTraces to: payments/S2, extract-spec/S012\n\nRefund an invoice.',
      'ticket',
    );

    expect(parsed.ids).toEqual([
      expect.objectContaining({ kind: 'ticket', id: 'payments.T3' }),
      {
        kind: 'user-story-reference',
        id: 'payments/S2',
        feature: 'payments',
        number: 2,
        place: { line: 2, column: 12, length: 11 },
      },
      {
        kind: 'user-story-reference',
        id: 'extract-spec/S12',
        feature: 'extract-spec',
        number: 12,
        place: { line: 2, column: 25, length: 17 },
      },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  const artifactsThatCite: { kind: ArtifactKind; text: string }[] = [
    { kind: 'feature-record', text: 'Feature: payments\n\nStarts with customers/S4.' },
    { kind: 'question', text: 'payments.Q2\n\nDoes customers/S4 cover refunds?' },
    { kind: 'spec', text: 'S1: As a customer, I want the address from customers/S4 on my invoice.' },
    { kind: 'requirements-list', text: '- REQ-1: Invoices. First described in customers/S4.' },
  ];

  it.each(artifactsThatCite)('finds the reference in a $kind', ({ kind, text }) => {
    const references = parseArtifact(text, kind).ids.filter(
      (id) => id.kind === 'user-story-reference',
    );

    expect(references).toEqual([expect.objectContaining({ id: 'customers/S4', number: 4 })]);
  });

  it('returns the User stories and the references of a Spec in the order they are written', () => {
    const parsed = parseArtifact(
      'S1: As a customer, I want what customers/S4 promises.\nS2: As a customer, I want a receipt.',
      'spec',
    );

    expect(parsed.ids.map((id) => id.id)).toEqual(['S1', 'customers/S4', 'S2']);
  });

  const textThatCitesNoUserStory: { name: string; text: string }[] = [
    { name: 'a path that goes on', text: 'See payments/S3/readme for more.' },
    { name: 'a path that starts earlier', text: 'See src/payments/S3 for more.' },
    { name: 'a file name', text: 'See payments/S3.md for more.' },
    { name: 'a web address', text: 'See https://example.test/payments/S3 for more.' },
    { name: 'capital letters in the short name', text: 'See Payments/S3 for more.' },
    { name: 'a lower-case s', text: 'See payments/s3 for more.' },
    { name: 'the number zero', text: 'See payments/S0 for more.' },
    { name: 'letters after the number', text: 'See payments/S3b for more.' },
    { name: 'a short name of more than 40 characters', text: `See ${'a'.repeat(41)}/S3 for more.` },
  ];

  it.each(textThatCitesNoUserStory)('does not read $name as a reference', ({ text }) => {
    const parsed = parseArtifact(`payments.Q1\n\n${text}`, 'question');

    expect(parsed.ids.map((id) => id.id)).toEqual(['payments.Q1']);
  });

  it('finds a reference that ends a sentence', () => {
    const parsed = parseArtifact('payments.Q1\n\nThis repeats payments/S3.', 'question');

    expect(parsed.ids.map((id) => id.id)).toEqual(['payments.Q1', 'payments/S3']);
  });
});
