import { describe, expect, it } from 'vitest';
import { parseArtifact } from './index.js';

describe('the Traces to line of a Ticket', () => {
  it('returns the User stories the Ticket traces to', () => {
    const parsed = parseArtifact(
      'payments.T3\n\nTraces to: payments/S3, payments/S4\n\n## What to build\n\nRefund an invoice.',
      'ticket',
    );

    expect(parsed.lines).toEqual([
      {
        kind: 'traces-to',
        targets: [
          {
            kind: 'user-story-reference',
            id: 'payments/S3',
            feature: 'payments',
            number: 3,
            place: { line: 3, column: 12, length: 11 },
          },
          {
            kind: 'user-story-reference',
            id: 'payments/S4',
            feature: 'payments',
            number: 4,
            place: { line: 3, column: 25, length: 11 },
          },
        ],
        place: { line: 3, column: 1, length: 35 },
      },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  it('returns no line for a Ticket that has none', () => {
    const parsed = parseArtifact('payments.T3\n\nRefund an invoice.', 'ticket');

    expect(parsed.lines).toEqual([]);
  });

  const otherWaysToWriteTheTargets: { name: string; line: string; targets: object[] }[] = [
    {
      name: 'one target',
      line: 'Traces to: payments/S3',
      targets: [{ id: 'payments/S3', place: { line: 2, column: 12, length: 11 } }],
    },
    {
      name: 'more than one space after the colon',
      line: 'Traces to:   payments/S3',
      targets: [{ id: 'payments/S3', place: { line: 2, column: 14, length: 11 } }],
    },
    {
      name: 'a space that does not break after the colon',
      line: 'Traces to:\u00a0payments/S3',
      targets: [{ id: 'payments/S3', place: { line: 2, column: 12, length: 11 } }],
    },
    {
      name: 'space before a comma and none after it',
      line: 'Traces to: payments/S3 ,payments/S4',
      targets: [
        { id: 'payments/S3', place: { line: 2, column: 12, length: 11 } },
        { id: 'payments/S4', place: { line: 2, column: 25, length: 11 } },
      ],
    },
    {
      name: 'a number with leading zeros',
      line: 'Traces to: payments/S03',
      targets: [{ id: 'payments/S3', place: { line: 2, column: 12, length: 12 } }],
    },
  ];

  it.each(otherWaysToWriteTheTargets)('reads a line with $name', ({ line, targets }) => {
    const parsed = parseArtifact(`payments.T3\n${line}`, 'ticket');

    expect(parsed.lines).toEqual([
      {
        kind: 'traces-to',
        targets: targets.map((target) => expect.objectContaining(target)),
        place: { line: 2, column: 1, length: line.length },
      },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  it('reads the line when it is indented or a list item', () => {
    const parsed = parseArtifact('payments.T3\n\n  - Traces to: payments/S3', 'ticket');

    expect(parsed.lines).toEqual([
      {
        kind: 'traces-to',
        targets: [expect.objectContaining({ id: 'payments/S3' })],
        place: { line: 3, column: 5, length: 22 },
      },
    ]);
  });

  it('does not read the words in the middle of a line of text', () => {
    const parsed = parseArtifact('payments.T3\n\nSee Traces to: payments/S3', 'ticket');

    expect(parsed.lines).toEqual([]);
    expect(parsed.problems).toEqual([]);
  });

  const targetsThatAreNoUserStory: { name: string; target: string }[] = [
    { name: 'a User story number without its Feature', target: 'S3' },
    { name: 'a Requirement', target: 'REQ-12' },
    { name: 'a legacy entry point', target: 'legacy:GET /invoices' },
    { name: 'a lower-case s', target: 'payments/s3' },
    { name: 'the number zero', target: 'payments/S0' },
    { name: 'a Ticket ID', target: 'payments.T2' },
    { name: 'two targets with no comma between them', target: 'payments/S3 payments/S4' },
  ];

  it.each(targetsThatAreNoUserStory)('reports a target that is $name', ({ target }) => {
    const parsed = parseArtifact(`payments.T3\nTraces to: payments/S1, ${target}`, 'ticket');

    expect(parsed.lines).toEqual([
      {
        kind: 'traces-to',
        targets: [expect.objectContaining({ id: 'payments/S1' })],
        place: { line: 2, column: 1, length: 24 + target.length },
      },
    ]);
    expect(parsed.problems).toEqual([
      {
        code: 'traces-to-target-invalid',
        severity: 'error',
        message: `"${target}" is not a User story cited from outside its Spec. On a Ticket, "Traces to:" names User stories such as "payments/S3".`,
        place: { line: 2, column: 25, length: target.length },
      },
    ]);
  });

  const linesWithAMissingTarget: { name: string; line: string; place: object }[] = [
    { name: 'nothing after the colon', line: 'Traces to:', place: { line: 2, column: 11, length: 0 } },
    { name: 'only a space after the colon', line: 'Traces to: ', place: { line: 2, column: 11, length: 0 } },
    { name: 'a comma at the end', line: 'Traces to: payments/S1,', place: { line: 2, column: 24, length: 0 } },
    { name: 'two commas in a row', line: 'Traces to: payments/S1,, payments/S2', place: { line: 2, column: 24, length: 0 } },
  ];

  it.each(linesWithAMissingTarget)('reports a line with $name', ({ line, place }) => {
    const parsed = parseArtifact(`payments.T3\n${line}`, 'ticket');

    expect(parsed.problems).toEqual([
      {
        code: 'line-target-missing',
        severity: 'error',
        message:
          'A target is missing on this "Traces to:" line. Write the line as "Traces to: <target>, <target>", or remove it.',
        place,
      },
    ]);
  });
});
