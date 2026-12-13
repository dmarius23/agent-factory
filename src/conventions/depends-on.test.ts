import { describe, expect, it } from 'vitest';
import { parseArtifact } from './index.js';

describe('the Depends on lines of a Feature record', () => {
  it('returns each Feature the Feature waits for, with its stage', () => {
    const parsed = parseArtifact(
      'Feature: invoices\nDepends on: payments@spec-approved, customers@shipped\n\nInvoices and how they are sent.',
      'feature-record',
    );

    expect(parsed.lines).toEqual([
      {
        kind: 'depends-on',
        targets: [
          { feature: 'payments', stage: 'spec-approved', place: { line: 2, column: 13, length: 22 } },
          { feature: 'customers', stage: 'shipped', place: { line: 2, column: 37, length: 17 } },
        ],
        place: { line: 2, column: 1, length: 53 },
      },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  it('reads every Depends on line of the record', () => {
    const parsed = parseArtifact(
      'Feature: invoices\nDepends on: payments@breakdown-approved\nDepends on: customers@shipped\n',
      'feature-record',
    );

    expect(parsed.lines).toEqual([
      {
        kind: 'depends-on',
        targets: [
          {
            feature: 'payments',
            stage: 'breakdown-approved',
            place: { line: 2, column: 13, length: 27 },
          },
        ],
        place: { line: 2, column: 1, length: 39 },
      },
      {
        kind: 'depends-on',
        targets: [
          { feature: 'customers', stage: 'shipped', place: { line: 3, column: 13, length: 17 } },
        ],
        place: { line: 3, column: 1, length: 29 },
      },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  const unknownStages = ['approved', 'spec', 'done', 'Shipped', 'spec_approved'];

  it.each(unknownStages)('reports the stage %s, which is none of the three stages', (stage) => {
    const parsed = parseArtifact(
      `Feature: invoices\nDepends on: payments@${stage}, customers@shipped`,
      'feature-record',
    );

    expect(parsed.lines).toEqual([
      expect.objectContaining({ targets: [expect.objectContaining({ feature: 'customers' })] }),
    ]);
    expect(parsed.problems).toEqual([
      {
        code: 'depends-on-stage-unknown',
        severity: 'error',
        message: `"${stage}" is not a stage. The stages are "spec-approved", "breakdown-approved" and "shipped".`,
        place: { line: 2, column: 22, length: stage.length },
      },
    ]);
  });

  const targetsThatAreNoFeatureAtAStage: { name: string; target: string }[] = [
    { name: 'a Feature without a stage', target: 'payments' },
    { name: 'a Feature with an empty stage', target: 'payments@' },
    { name: 'a stage without a Feature', target: '@shipped' },
    { name: 'capital letters in the short name', target: 'Payments@shipped' },
    { name: 'a space before the stage', target: 'payments @shipped' },
    { name: 'a User story', target: 'payments/S3' },
    { name: 'two stages', target: 'payments@shipped@shipped' },
  ];

  it.each(targetsThatAreNoFeatureAtAStage)('reports a target that is $name', ({ target }) => {
    const parsed = parseArtifact(
      `Feature: invoices\nDepends on: ${target}, customers@shipped`,
      'feature-record',
    );

    expect(parsed.lines).toEqual([
      expect.objectContaining({ targets: [expect.objectContaining({ feature: 'customers' })] }),
    ]);
    expect(parsed.problems).toEqual([
      {
        code: 'depends-on-target-invalid',
        severity: 'error',
        message: `"${target}" is not a Feature at a stage. "Depends on:" names the short name of a Feature and a stage, such as "payments@spec-approved".`,
        place: { line: 2, column: 13, length: target.length },
      },
    ]);
  });

  it('reports a Feature that depends on itself', () => {
    const parsed = parseArtifact(
      'Feature: invoices\nDepends on: payments@shipped, invoices@spec-approved',
      'feature-record',
    );

    expect(parsed.lines).toEqual([
      expect.objectContaining({ targets: [expect.objectContaining({ feature: 'payments' })] }),
    ]);
    expect(parsed.problems).toEqual([
      {
        code: 'depends-on-self',
        severity: 'error',
        message:
          'Feature "invoices" cannot depend on itself. Remove "invoices@spec-approved" from the line.',
        place: { line: 2, column: 31, length: 22 },
      },
    ]);
  });

  it('reports a Depends on line that names no target', () => {
    const parsed = parseArtifact('Feature: invoices\nDepends on:', 'feature-record');

    expect(parsed.problems).toEqual([
      {
        code: 'line-target-missing',
        severity: 'error',
        message:
          'A target is missing on this "Depends on:" line. Write the line as "Depends on: <short name>@<stage>, <short name>@<stage>", or remove it.',
        place: { line: 2, column: 12, length: 0 },
      },
    ]);
  });
});
