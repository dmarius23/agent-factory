import { describe, expect, it } from 'vitest';
import { parseArtifact } from './index.js';

const parsed = (text: string) => parseArtifact(text, 'accepted-commits');

describe('the accepted-commits file', () => {
  it('reads a commit accepted with a Ticket', () => {
    const { lines, problems } = parsed('# Accepted commits\n\n4f2a9c1e payments.T7\n');

    expect(problems).toEqual([]);
    expect(lines).toEqual([
      {
        kind: 'accepted-commit',
        commit: '4f2a9c1e',
        ticket: 'payments.T7',
        feature: 'payments',
        place: { line: 3, column: 1, length: 20 },
      },
    ]);
  });

  it('reads a commit accepted with a reason', () => {
    const { lines, problems } = parsed('4f2a9c1 none: Hotfix of a typo in a label\n');

    expect(problems).toEqual([]);
    expect(lines).toEqual([
      {
        kind: 'accepted-commit',
        commit: '4f2a9c1',
        reason: 'Hotfix of a typo in a label',
        place: { line: 1, column: 1, length: 41 },
      },
    ]);
  });

  it.each([
    ['a full commit ID', '4f2a9c1e5b7d4f2a9c1e5b7d4f2a9c1e5b7d4f2a payments.T7'],
    ['a list marker in front', '- 4f2a9c1 payments.T7'],
    ['capital letters in the commit', '4F2A9C1 payments.T7'],
    ['leading zeros in the Ticket number', '4f2a9c1 payments.T07'],
  ])('accepts %s', (_why, line) => {
    const { lines, problems } = parsed(line);

    expect(problems).toEqual([]);
    expect(lines).toHaveLength(1);
  });

  it('writes the Ticket without leading zeros', () => {
    const [line] = parsed('4f2a9c1 payments.T07').lines;

    expect(line).toMatchObject({ ticket: 'payments.T7' });
  });

  it('skips blank lines, headings and quoted explanations', () => {
    const { lines, problems } = parsed('# Accepted\n\n> One line per commit.\n   \n');

    expect(lines).toEqual([]);
    expect(problems).toEqual([]);
  });

  it.each([
    ['a commit of fewer than seven characters', 'abc12 payments.T7'],
    ['a commit that is not hexadecimal', 'xyz1234 payments.T7'],
    ['no Ticket and no reason', '4f2a9c1'],
    ['a Ticket ID that is not one', '4f2a9c1 payments.7'],
    ['none without a reason', '4f2a9c1 none:'],
    ['none without a colon', '4f2a9c1 none hotfix'],
    ['two Tickets on one line', '4f2a9c1 payments.T7 payments.T8'],
  ])('reports a line with %s', (_why, line) => {
    const { lines, problems } = parsed(`${line}\n`);

    expect(lines).toEqual([]);
    expect(problems).toEqual([
      {
        code: 'accepted-commit-unreadable',
        severity: 'warning',
        message: expect.stringContaining('<commit> <Ticket ID>') as string,
        place: { line: 1, column: 1, length: line.length },
      },
    ]);
  });
});
