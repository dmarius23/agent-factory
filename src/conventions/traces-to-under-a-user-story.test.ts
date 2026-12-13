import { describe, expect, it } from 'vitest';
import { parseArtifact } from './index.js';

describe('the Traces to line under a User story of a Spec', () => {
  it('returns the Requirements and legacy entry points, attached to the User story above it', () => {
    const spec = [
      '## User stories',
      '',
      '1. S1: As a customer, I want to pay an invoice by card.',
      '   Traces to: REQ-12, legacy:GET /invoices/{id}/pay',
      '2. S2: As a customer, I want a receipt.',
      '',
      '   Traces to: legacy: POST /receipts , REQ-007',
      '3. S3: As an auditor, I want to see who refunded what.',
    ].join('\n');

    const parsed = parseArtifact(spec, 'spec');

    expect(parsed.lines).toEqual([
      {
        kind: 'traces-to',
        userStory: 1,
        targets: [
          {
            kind: 'requirement',
            id: 'REQ-12',
            number: 12,
            place: { line: 4, column: 15, length: 6 },
          },
          {
            kind: 'legacy-entry-point',
            id: 'legacy:GET /invoices/{id}/pay',
            name: 'GET /invoices/{id}/pay',
            place: { line: 4, column: 23, length: 29 },
          },
        ],
        place: { line: 4, column: 4, length: 48 },
      },
      {
        kind: 'traces-to',
        userStory: 2,
        targets: [
          {
            kind: 'legacy-entry-point',
            id: 'legacy:POST /receipts',
            name: 'POST /receipts',
            place: { line: 7, column: 15, length: 22 },
          },
          {
            kind: 'requirement',
            id: 'REQ-7',
            number: 7,
            place: { line: 7, column: 40, length: 7 },
          },
        ],
        place: { line: 7, column: 4, length: 43 },
      },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  it('runs a legacy name to the end of the line, colons and spaces included', () => {
    const parsed = parseArtifact(
      'S1: As a clerk, I want to print.\nTraces to: legacy:Menu: File > Print invoice',
      'spec',
    );

    expect(parsed.lines).toEqual([
      expect.objectContaining({
        userStory: 1,
        targets: [
          {
            kind: 'legacy-entry-point',
            id: 'legacy:Menu: File > Print invoice',
            name: 'Menu: File > Print invoice',
            place: { line: 2, column: 12, length: 33 },
          },
        ],
      }),
    ]);
  });

  it('attaches the line to the User story above it when other lines stand between them', () => {
    const parsed = parseArtifact(
      'S1: As a customer, I want a receipt.\nS2: As a clerk, I want to print.\nSource: extracted\nTraces to: REQ-3',
      'spec',
    );

    expect(parsed.lines).toEqual([expect.objectContaining({ userStory: 2 })]);
  });

  const linesUnderNoUserStory: { name: string; spec: string; line: number }[] = [
    {
      name: 'before the first User story',
      spec: '## User stories\n\nTraces to: REQ-3\n\nS1: As a customer, I want a receipt.',
      line: 3,
    },
    {
      name: 'after a heading that follows the User story',
      spec: 'S1: As a customer, I want a receipt.\n\n## Out of scope\n\nTraces to: REQ-3',
      line: 5,
    },
  ];

  it.each(linesUnderNoUserStory)('reports a line $name', ({ spec, line }) => {
    const parsed = parseArtifact(spec, 'spec');

    expect(parsed.lines).toEqual([]);
    expect(parsed.problems).toEqual([
      {
        code: 'traces-to-without-user-story',
        severity: 'error',
        message:
          'This "Traces to:" line stands under no User story. Write it directly under the User story it belongs to.',
        place: { line, column: 1, length: 16 },
      },
    ]);
  });

  const targetsThatAreNeither: { name: string; target: string }[] = [
    { name: 'a User story', target: 'payments/S3' },
    { name: 'a Requirement in lower-case letters', target: 'req-12' },
    { name: 'a Requirement with the number zero', target: 'REQ-0' },
    { name: 'a Requirement without its hyphen', target: 'REQ12' },
    { name: 'a legacy entry point without a name', target: 'legacy:' },
    { name: 'a legacy entry point without the word legacy', target: 'GET /invoices' },
    { name: 'the word legacy with a capital', target: 'Legacy:GET /invoices' },
  ];

  it.each(targetsThatAreNeither)('reports a target that is $name', ({ target }) => {
    const parsed = parseArtifact(
      `S1: As a customer, I want a receipt.\nTraces to: ${target}, REQ-3`,
      'spec',
    );

    expect(parsed.lines).toEqual([
      expect.objectContaining({ targets: [expect.objectContaining({ id: 'REQ-3' })] }),
    ]);
    expect(parsed.problems).toEqual([
      {
        code: 'traces-to-target-invalid',
        severity: 'error',
        message: `"${target}" is not a Requirement or a legacy entry point. Under a User story, "Traces to:" names Requirements such as "REQ-12" and legacy entry points such as "legacy:GET /invoices".`,
        place: { line: 2, column: 12, length: target.length },
      },
    ]);
  });
});
