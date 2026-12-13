import { describe, expect, it } from 'vitest';
import { parseArtifact } from './index.js';
import type { Place } from './index.js';

describe('the short name of a Feature, read from its record', () => {
  it('returns the short name from the Feature line that opens the record', () => {
    const parsed = parseArtifact(
      'Feature: payments\nDepends on: customers@spec-approved\n\nInvoices and how they are paid.',
      'feature-record',
    );

    expect(parsed.ids).toEqual([
      { kind: 'feature', id: 'payments', place: { line: 1, column: 10, length: 8 } },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  const validShortNames = ['payments', 'extract-spec', 'billing-v2', 'a', 'a'.repeat(40)];

  it.each(validShortNames)('accepts the short name %s', (shortName) => {
    const parsed = parseArtifact(`Feature: ${shortName}\n`, 'feature-record');

    expect(parsed.ids).toEqual([
      { kind: 'feature', id: shortName, place: { line: 1, column: 10, length: shortName.length } },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  it('skips empty lines before the Feature line', () => {
    const parsed = parseArtifact('\n\nFeature: payments', 'feature-record');

    expect(parsed.ids).toEqual([
      { kind: 'feature', id: 'payments', place: { line: 3, column: 10, length: 8 } },
    ]);
  });

  const brokenShortNames: { name: string; written: string }[] = [
    { name: 'capital letters', written: 'Payments' },
    { name: 'an underscore', written: 'extract_spec' },
    { name: 'a space', written: 'extract spec' },
    { name: 'a digit at the start', written: '2fa' },
    { name: 'a hyphen at the start', written: '-payments' },
    { name: 'a dot', written: 'payments.v2' },
    { name: 'more than 40 characters', written: 'a'.repeat(41) },
  ];

  it.each(brokenShortNames)('reports a short name with $name', ({ written }) => {
    const parsed = parseArtifact(`Feature: ${written}\n\nSome text.`, 'feature-record');

    expect(parsed.ids).toEqual([]);
    expect(parsed.problems).toEqual([
      {
        code: 'feature-short-name-invalid',
        severity: 'error',
        message: `"${written}" is not a valid short name for a Feature. Use lower-case letters, digits and hyphens, start with a letter, and use at most 40 characters.`,
        place: { line: 1, column: 10, length: written.length },
      },
    ]);
  });

  const otherSpaceAfterTheColon: { name: string; line: string; column: number }[] = [
    { name: 'two spaces after the colon and spaces at the end', line: 'Feature:  payments  ', column: 11 },
    { name: 'a tab after the colon', line: 'Feature:\tpayments', column: 10 },
  ];

  it.each(otherSpaceAfterTheColon)('reads the short name with $name', ({ line, column }) => {
    const parsed = parseArtifact(line, 'feature-record');

    expect(parsed.ids).toEqual([
      { kind: 'feature', id: 'payments', place: { line: 1, column, length: 8 } },
    ]);
  });

  it('reports a short name written as code, and quotes it as it is written', () => {
    const parsed = parseArtifact('Feature: `payments`', 'feature-record');

    expect(parsed.ids).toEqual([]);
    expect(parsed.problems).toEqual([
      {
        code: 'feature-short-name-invalid',
        severity: 'error',
        message:
          '"`payments`" is not a valid short name for a Feature. Use lower-case letters, digits and hyphens, start with a letter, and use at most 40 characters.',
        place: { line: 1, column: 10, length: 10 },
      },
    ]);
  });

  const withoutFeatureLine: { name: string; text: string; firstLine: Place }[] = [
    {
      name: 'that opens with other text',
      text: 'Invoices and how they are paid.\n\nFeature: payments',
      firstLine: { line: 1, column: 1, length: 31 },
    },
    {
      name: 'whose Feature line has no short name',
      text: 'Feature:\n\nInvoices.',
      firstLine: { line: 1, column: 1, length: 8 },
    },
    {
      name: 'whose Feature line is written in bold',
      text: '**Feature:** payments',
      firstLine: { line: 1, column: 1, length: 21 },
    },
    {
      name: 'whose Feature line has no capital',
      text: '\n\n  feature: payments',
      firstLine: { line: 3, column: 3, length: 17 },
    },
    { name: 'that is empty', text: '', firstLine: { line: 1, column: 1, length: 0 } },
  ];

  it.each(withoutFeatureLine)('reports a record $name', ({ text, firstLine }) => {
    const parsed = parseArtifact(text, 'feature-record');

    expect(parsed.ids).toEqual([]);
    expect(parsed.problems).toEqual([
      {
        code: 'feature-line-missing',
        severity: 'error',
        message:
          'A Feature record opens with the line "Feature: <short name>", for example "Feature: payments". Write it as the first line.',
        place: firstLine,
      },
    ]);
  });
});
