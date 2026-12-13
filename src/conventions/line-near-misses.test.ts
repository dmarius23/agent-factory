import { describe, expect, it } from 'vitest';
import { parseArtifact } from './index.js';
import type { ArtifactKind, ProblemCode } from './index.js';

const WHAT_IS_WRONG: Partial<Record<ProblemCode, string>> = {
  'line-key-capitals': 'but the capitals of its key differ',
  'line-key-misspelled': 'but its key is spelled differently',
  'line-colon-missing': 'but the colon after the key is missing',
  'line-space-missing': 'but the space after the colon is missing',
};

describe('a line that is almost a Traces to line', () => {
  const nearMisses: { name: string; line: string; code: ProblemCode; length: number }[] = [
    { name: 'a lower-case key', line: 'traces to: payments/S3', code: 'line-key-capitals', length: 9 },
    { name: 'a capital too many', line: 'Traces To: payments/S3', code: 'line-key-capitals', length: 9 },
    { name: 'a key in capitals', line: 'TRACES TO: payments/S3', code: 'line-key-capitals', length: 9 },
    { name: 'a letter missing in the key', line: 'Trace to: payments/S3', code: 'line-key-misspelled', length: 8 },
    { name: 'a hyphen in the key', line: 'Traces-to: payments/S3', code: 'line-key-misspelled', length: 9 },
    { name: 'the key written as one word', line: 'Tracesto: payments/S3', code: 'line-key-misspelled', length: 8 },
    { name: 'a space before the colon', line: 'Traces to : payments/S3', code: 'line-key-misspelled', length: 10 },
    { name: 'no colon', line: 'Traces to payments/S3, payments/S4', code: 'line-colon-missing', length: 9 },
    { name: 'no space after the colon', line: 'Traces to:payments/S3', code: 'line-space-missing', length: 10 },
  ];

  it.each(nearMisses)('is reported on a Ticket when it has $name', ({ line, code, length }) => {
    const parsed = parseArtifact(`payments.T3\n\n${line}`, 'ticket');

    expect(parsed.lines).toEqual([]);
    expect(parsed.problems).toEqual([
      {
        code,
        severity: 'warning',
        message: `"${line.slice(0, length)}" looks like the line "Traces to:", ${WHAT_IS_WRONG[code]}. Write the line as "Traces to: <target>, <target>".`,
        place: { line: 3, column: 1, length },
      },
    ]);
  });

  it('is reported under a User story of a Spec', () => {
    const parsed = parseArtifact('S1: As a customer, I want a receipt.\n   traces to: REQ-3', 'spec');

    expect(parsed.lines).toEqual([]);
    expect(parsed.problems).toEqual([
      expect.objectContaining({
        code: 'line-key-capitals',
        place: { line: 2, column: 4, length: 9 },
      }),
    ]);
  });
});

describe('a line that is almost a Depends on line', () => {
  const nearMisses: { name: string; line: string; code: ProblemCode; length: number }[] = [
    { name: 'a lower-case key', line: 'depends on: payments@shipped', code: 'line-key-capitals', length: 10 },
    { name: 'a capital too many', line: 'Depends On: payments@shipped', code: 'line-key-capitals', length: 10 },
    { name: 'a letter missing in the key', line: 'Depend on: payments@shipped', code: 'line-key-misspelled', length: 9 },
    { name: 'the key written as one word', line: 'Dependson: payments@shipped', code: 'line-key-misspelled', length: 9 },
    { name: 'no colon', line: 'Depends on payments@shipped', code: 'line-colon-missing', length: 10 },
    { name: 'no space after the colon', line: 'Depends on:payments@shipped', code: 'line-space-missing', length: 11 },
  ];

  it.each(nearMisses)('is reported on a Feature record when it has $name', ({ line, code, length }) => {
    const parsed = parseArtifact(`Feature: invoices\n${line}`, 'feature-record');

    expect(parsed.lines).toEqual([]);
    expect(parsed.problems).toEqual([
      {
        code,
        severity: 'warning',
        message: `"${line.slice(0, length)}" looks like the line "Depends on:", ${WHAT_IS_WRONG[code]}. Write the line as "Depends on: <short name>@<stage>, <short name>@<stage>".`,
        place: { line: 2, column: 1, length },
      },
    ]);
  });
});

describe('text that only resembles a line', () => {
  const ordinaryText: { name: string; kind: ArtifactKind; text: string }[] = [
    { name: 'a sentence that starts with the words of the key', kind: 'ticket', text: 'payments.T3\n\nTraces to the old screens are kept in the archive.' },
    { name: 'another key', kind: 'ticket', text: 'payments.T3\n\nBlocked by: payments.T2' },
    { name: 'the words in the middle of a line', kind: 'ticket', text: 'payments.T3\n\nSee traces to: payments/S3' },
    { name: 'a line that belongs on another kind of artifact', kind: 'ticket', text: 'payments.T3\n\ndepends on: payments@shipped' },
    { name: 'a sentence that starts with the words of the key', kind: 'feature-record', text: 'Feature: invoices\n\nDepends on the weather.' },
    { name: 'a longer word before the colon', kind: 'feature-record', text: 'Feature: invoices\n\nDepending on: the season' },
  ];

  it.each(ordinaryText)('is left alone: $name, in a $kind', ({ kind, text }) => {
    const parsed = parseArtifact(text, kind);

    expect(parsed.lines).toEqual([]);
    expect(parsed.problems).toEqual([]);
  });
});

describe('a line inside code', () => {
  const linesInCode: { name: string; kind: ArtifactKind; text: string }[] = [
    { name: 'a Traces to line in a code block of a Ticket', kind: 'ticket', text: 'payments.T3\n\n```\nTraces to: payments/S9\n```' },
    { name: 'a near miss in a code block of a Ticket', kind: 'ticket', text: 'payments.T3\n\n```\ntraces to: payments/S9\n```' },
    { name: 'a Traces to line in a code span of a Ticket', kind: 'ticket', text: 'payments.T3\n\n`Traces to: payments/S9`' },
    { name: 'a Traces to line in a code block of a Spec', kind: 'spec', text: 'S1: As a customer, I want a receipt.\n~~~\nTraces to: REQ-9\n~~~' },
    { name: 'a Depends on line in a code block of a Feature record', kind: 'feature-record', text: 'Feature: invoices\n\n```\nDepends on: payments@shipped\n```' },
  ];

  it.each(linesInCode)('is ignored: $name', ({ kind, text }) => {
    const parsed = parseArtifact(text, kind);

    expect(parsed.lines).toEqual([]);
    expect(parsed.problems).toEqual([]);
  });
});

describe('text with Windows line ends', () => {
  it('gives the same lines as with other line ends', () => {
    const parsed = parseArtifact(
      'payments.T3\r\n\r\nTraces to: payments/S3, payments/S4\r\n\r\nRefund an invoice.\r\n',
      'ticket',
    );

    expect(parsed.lines).toEqual([
      {
        kind: 'traces-to',
        targets: [
          expect.objectContaining({ id: 'payments/S3', place: { line: 3, column: 12, length: 11 } }),
          expect.objectContaining({ id: 'payments/S4', place: { line: 3, column: 25, length: 11 } }),
        ],
        place: { line: 3, column: 1, length: 35 },
      },
    ]);
    expect(parsed.problems).toEqual([]);
  });
});
