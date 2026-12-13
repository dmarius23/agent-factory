import { describe, expect, it } from 'vitest';
import { parseArtifact } from './index.js';
import type { ArtifactKind } from './index.js';

describe('text inside code', () => {
  it('is not read in a fenced code block, and what follows the block keeps its place', () => {
    const spec = [
      'S1: As a customer, I want a receipt.',
      '',
      '```text',
      'S2: As an example of how a User story is written.',
      'It cites payments/S9.',
      '```',
      '',
      'S3: As a customer, I want what customers/S4 promises.',
    ].join('\n');

    const parsed = parseArtifact(spec, 'spec');

    expect(parsed.ids).toEqual([
      expect.objectContaining({ id: 'S1', place: { line: 1, column: 1, length: 2 } }),
      expect.objectContaining({ id: 'S3', place: { line: 8, column: 1, length: 2 } }),
      expect.objectContaining({ id: 'customers/S4', place: { line: 8, column: 32, length: 12 } }),
    ]);
    expect(parsed.problems).toEqual([]);
  });

  it('is not read in a code block fenced with tildes or with a longer fence', () => {
    const list = [
      '- REQ-1: Customers pay invoices online.',
      '~~~',
      '- REQ-2: An example.',
      '~~~',
      '````markdown',
      '```',
      '- REQ-3: An example inside an example.',
      '```',
      '````',
      '- REQ-4: Receipts are sent by email.',
    ].join('\n');

    const parsed = parseArtifact(list, 'requirements-list');

    expect(parsed.ids.map((requirement) => requirement.id)).toEqual(['REQ-1', 'REQ-4']);
  });

  it('is not read in a code block that is never closed', () => {
    const parsed = parseArtifact('S1: As a customer, I want a receipt.\n\n```\nS2: An example.', 'spec');

    expect(parsed.ids.map((userStory) => userStory.id)).toEqual(['S1']);
  });

  it('is not read in a code span, and what follows on the line keeps its place', () => {
    const parsed = parseArtifact(
      'payments.T3\n\nCite a User story as `payments/S3` or ``billing/S1``. This one implements customers/S4.',
      'ticket',
    );

    expect(parsed.ids).toEqual([
      expect.objectContaining({ id: 'payments.T3' }),
      expect.objectContaining({ id: 'customers/S4', place: { line: 3, column: 75, length: 12 } }),
    ]);
  });

  it('stays part of the text of a User story', () => {
    const parsed = parseArtifact(
      'S4: As a developer, I want to cite a User story as `payments/S3`.',
      'spec',
    );

    expect(parsed.ids).toEqual([
      {
        kind: 'user-story',
        id: 'S4',
        number: 4,
        text: 'As a developer, I want to cite a User story as `payments/S3`.',
        removed: false,
        place: { line: 1, column: 1, length: 2 },
      },
    ]);
  });

  it('is not read in a code block that is indented inside a list item', () => {
    const spec = [
      '1. S1: As a customer, I want a receipt.',
      '',
      '    ```',
      '    S2: An example.',
      '    ```',
      '2. S3: As a customer, I want a refund.',
    ].join('\n');

    const parsed = parseArtifact(spec, 'spec');

    expect(parsed.ids.map((userStory) => userStory.id)).toEqual(['S1', 'S3']);
  });

  it('is not read in a code block inside a quotation', () => {
    const parsed = parseArtifact(
      'payments.Q1\n\n> ```\n> See payments/S9.\n> ```\n\nDoes customers/S4 cover refunds?',
      'question',
    );

    expect(parsed.ids.map((id) => id.id)).toEqual(['payments.Q1', 'customers/S4']);
  });

  it('is told from a line that only opens with a code span of three backticks', () => {
    const spec = [
      'S1: As a customer, I want a receipt.',
      '```payments/S3``` is how a User story is cited.',
      'S2: As a customer, I want a refund.',
    ].join('\n');

    const parsed = parseArtifact(spec, 'spec');

    expect(parsed.ids.map((id) => id.id)).toEqual(['S1', 'S2']);
  });

  const firstLinesInCode: { kind: ArtifactKind; text: string }[] = [
    { kind: 'ticket', text: '`payments.T3`\n\nRefund an invoice.' },
    { kind: 'question', text: '```\npayments.Q2\n```\n\npayments.Q3' },
    { kind: 'feature-record', text: '```\nFeature: payments\n```\n' },
  ];

  it.each(firstLinesInCode)('does not stand in for the first line of a $kind', ({ kind, text }) => {
    expect(parseArtifact(text, kind).ids).toEqual([]);
  });
});
