import { describe, expect, it } from 'vitest';
import { parseArtifact } from './index.js';

describe('the Requirements of a requirements list', () => {
  it('returns each Requirement that opens a list item, a table row, a heading or a paragraph', () => {
    const list = [
      '# Requirements',
      '',
      '- REQ-1: Customers pay invoices online.',
      '- **REQ-2** Receipts are sent by email. Withdrawn.',
      '',
      '| ID | Requirement |',
      '| --- | --- |',
      '| REQ-3 | Refunds within 14 days. |',
      '',
      '## REQ-20 Audit trail',
      '',
      'REQ-21: Every refund names who approved it.',
    ].join('\n');

    const parsed = parseArtifact(list, 'requirements-list');

    expect(parsed.ids).toEqual([
      { kind: 'requirement', id: 'REQ-1', number: 1, place: { line: 3, column: 3, length: 5 } },
      { kind: 'requirement', id: 'REQ-2', number: 2, place: { line: 4, column: 5, length: 5 } },
      { kind: 'requirement', id: 'REQ-3', number: 3, place: { line: 8, column: 3, length: 5 } },
      { kind: 'requirement', id: 'REQ-20', number: 20, place: { line: 10, column: 4, length: 6 } },
      { kind: 'requirement', id: 'REQ-21', number: 21, place: { line: 12, column: 1, length: 6 } },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  it('reads a number with leading zeros as the same number', () => {
    const parsed = parseArtifact('- REQ-012: Refunds within 14 days.', 'requirements-list');

    expect(parsed.ids).toEqual([
      { kind: 'requirement', id: 'REQ-12', number: 12, place: { line: 1, column: 3, length: 7 } },
    ]);
  });

  const markedRequirements: { name: string; line: string; column: number }[] = [
    { name: 'struck through, as a withdrawn Requirement may be', line: '- ~~REQ-5~~ Paper invoices.', column: 5 },
    { name: 'in italics', line: '- *REQ-5* Paper invoices.', column: 4 },
    { name: 'as a link', line: '- [REQ-5](https://example.test/req-5) Paper invoices.', column: 4 },
    { name: 'in bold and struck through', line: '| **~~REQ-5~~** | Paper invoices. |', column: 7 },
  ];

  it.each(markedRequirements)('reads a Requirement written $name', ({ line, column }) => {
    const parsed = parseArtifact(line, 'requirements-list');

    expect(parsed.ids).toEqual([
      { kind: 'requirement', id: 'REQ-5', number: 5, place: { line: 1, column, length: 5 } },
    ]);
  });

  const linesThatDeclareNoRequirement: { name: string; line: string }[] = [
    { name: 'a Requirement cited in the middle of a sentence', line: '- Replaces REQ-2 and REQ-3.' },
    { name: 'lower-case letters', line: '- req-3: Refunds within 14 days.' },
    { name: 'the number zero', line: '- REQ-0: Refunds within 14 days.' },
    { name: 'no hyphen', line: '- REQ3: Refunds within 14 days.' },
    { name: 'letters after the number', line: '- REQ-3a: Refunds within 14 days.' },
    { name: 'a longer word that ends like a Requirement ID', line: 'PREQ-3: Refunds within 14 days.' },
  ];

  it.each(linesThatDeclareNoRequirement)('does not read $name as a Requirement', ({ line }) => {
    const parsed = parseArtifact(`# Requirements\n\n${line}\n`, 'requirements-list');

    expect(parsed.ids).toEqual([]);
    expect(parsed.problems).toEqual([]);
  });
});
