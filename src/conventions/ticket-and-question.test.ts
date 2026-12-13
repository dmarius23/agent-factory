import { describe, expect, it } from 'vitest';
import { parseArtifact } from './index.js';
import type { Place } from './index.js';

describe('the ID of a Ticket, read from its first line', () => {
  it('returns the Ticket ID that opens the text', () => {
    const parsed = parseArtifact(
      'payments.T3\n\n## What to build\n\nRefund an invoice.',
      'ticket',
    );

    expect(parsed.ids).toEqual([
      {
        kind: 'ticket',
        id: 'payments.T3',
        feature: 'payments',
        number: 3,
        place: { line: 1, column: 1, length: 11 },
      },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  it('skips empty lines and the spaces around the ID', () => {
    const parsed = parseArtifact('\n  extract-spec.T12  \n\nText.', 'ticket');

    expect(parsed.ids).toEqual([
      {
        kind: 'ticket',
        id: 'extract-spec.T12',
        feature: 'extract-spec',
        number: 12,
        place: { line: 2, column: 3, length: 16 },
      },
    ]);
  });

  it('reads a number with leading zeros as the same number', () => {
    const parsed = parseArtifact('payments.T007\n', 'ticket');

    expect(parsed.ids.map((ticket) => ticket.id)).toEqual(['payments.T7']);
    expect(parsed.problems).toEqual([]);
  });

  it('does not take a Ticket ID cited further down as the ID of the Ticket', () => {
    const parsed = parseArtifact('payments.T3\n\nBuilt on top of payments.T2.', 'ticket');

    expect(parsed.ids.map((ticket) => ticket.id)).toEqual(['payments.T3']);
  });

  const firstLinesThatAreNoTicketId: { name: string; text: string; firstLine: Place }[] = [
    {
      name: 'a title',
      text: 'Refund an invoice\n\npayments.T3',
      firstLine: { line: 1, column: 1, length: 17 },
    },
    {
      name: 'the ID followed by a title',
      text: 'payments.T3 Refund an invoice',
      firstLine: { line: 1, column: 1, length: 29 },
    },
    { name: 'a lower-case t', text: 'payments.t3\n', firstLine: { line: 1, column: 1, length: 11 } },
    {
      name: 'capital letters in the short name',
      text: 'Payments.T3\n',
      firstLine: { line: 1, column: 1, length: 11 },
    },
    { name: 'the number zero', text: 'payments.T0\n', firstLine: { line: 1, column: 1, length: 11 } },
    {
      name: 'a short name of more than 40 characters',
      text: `${'a'.repeat(41)}.T3\n`,
      firstLine: { line: 1, column: 1, length: 44 },
    },
    {
      name: 'the ID of a Question',
      text: 'payments.Q3\n',
      firstLine: { line: 1, column: 1, length: 11 },
    },
    {
      name: 'a near miss after empty lines',
      text: '\n\n  payments.t3',
      firstLine: { line: 3, column: 3, length: 11 },
    },
    { name: 'no text at all', text: '', firstLine: { line: 1, column: 1, length: 0 } },
  ];

  it.each(firstLinesThatAreNoTicketId)('reports a first line with $name', ({ text, firstLine }) => {
    const parsed = parseArtifact(text, 'ticket');

    expect(parsed.ids).toEqual([]);
    expect(parsed.problems).toEqual([
      {
        code: 'ticket-first-line-not-id',
        severity: 'error',
        message:
          'A Ticket opens with its Ticket ID alone on the first line, for example "payments.T3": the short name of its Feature, a dot, a capital T and a number from 1. Write it as the first line.',
        place: firstLine,
      },
    ]);
  });
});

describe('the ID of a Question, read from its first line', () => {
  it('returns the Question ID that opens the text', () => {
    const parsed = parseArtifact(
      'payments.Q2\n\nMay a paid invoice be refunded in part?',
      'question',
    );

    expect(parsed.ids).toEqual([
      {
        kind: 'question',
        id: 'payments.Q2',
        feature: 'payments',
        number: 2,
        place: { line: 1, column: 1, length: 11 },
      },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  it('reads a number with leading zeros as the same number', () => {
    const parsed = parseArtifact('payments.Q02\n', 'question');

    expect(parsed.ids.map((question) => question.id)).toEqual(['payments.Q2']);
  });

  const firstLinesThatAreNoQuestionId: { name: string; text: string; firstLine: Place }[] = [
    {
      name: 'the question itself',
      text: 'May a paid invoice be refunded in part?',
      firstLine: { line: 1, column: 1, length: 39 },
    },
    { name: 'a lower-case q', text: 'payments.q2\n', firstLine: { line: 1, column: 1, length: 11 } },
    { name: 'the number zero', text: 'payments.Q0\n', firstLine: { line: 1, column: 1, length: 11 } },
    {
      name: 'the ID of a Ticket',
      text: 'payments.T2\n',
      firstLine: { line: 1, column: 1, length: 11 },
    },
    { name: 'no text at all', text: '\n\n', firstLine: { line: 1, column: 1, length: 0 } },
  ];

  it.each(firstLinesThatAreNoQuestionId)(
    'reports a first line with $name',
    ({ text, firstLine }) => {
      const parsed = parseArtifact(text, 'question');

      expect(parsed.ids).toEqual([]);
      expect(parsed.problems).toEqual([
        {
          code: 'question-first-line-not-id',
          severity: 'error',
          message:
            'A Question opens with its Question ID alone on the first line, for example "payments.Q2": the short name of its Feature, a dot, a capital Q and a number from 1. Write it as the first line.',
          place: firstLine,
        },
      ]);
    },
  );
});
