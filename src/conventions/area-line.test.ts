import { describe, expect, it } from 'vitest';
import { parseArtifact } from './index.js';

const patternsOf = (text: string) =>
  parseArtifact(text, 'spec')
    .lines.filter((line) => line.kind === 'area')
    .map((line) => line.patterns.map(({ value }) => value));

describe('the Area line of a Spec', () => {
  it.each([
    ['one pattern', 'Area: src/payments/**', [['src/payments/**']]],
    [
      'patterns separated by commas',
      'Area: src/payments/**, db/migrations/*payment*',
      [['src/payments/**', 'db/migrations/*payment*']],
    ],
    [
      'a pattern that matches no file yet',
      'Area: src/not-built-yet/**',
      [['src/not-built-yet/**']],
    ],
    ['a list item', '- Area: src/payments/**', [['src/payments/**']]],
  ])('is read from %s', (_name, line, expected) => {
    expect(patternsOf(`Feature: payments\n${line}\n\n## User stories\n`)).toEqual(expected);
  });

  it('is read as a row of a header table', () => {
    const table = '| Feature | `payments` |\n| --- | --- |\n| Area | src/payments/**, db/*.sql |\n';

    expect(patternsOf(table)).toEqual([['src/payments/**', 'db/*.sql']]);
  });

  it('says where each pattern stands', () => {
    const parsed = parseArtifact('Area: src/a/**, lib/b\n', 'spec');

    expect(parsed.lines).toEqual([
      {
        kind: 'area',
        patterns: [
          { value: 'src/a/**', place: { line: 1, column: 7, length: 8 } },
          { value: 'lib/b', place: { line: 1, column: 17, length: 5 } },
        ],
        place: { line: 1, column: 1, length: 21 },
      },
    ]);
  });

  it.each([
    ['an absolute path', 'Area: /src/payments/**'],
    ['a path that climbs out of the repository', 'Area: ../other/**'],
    ['a pattern that starts with a backslash', 'Area: src\\payments'],
  ])('reports %s with how to fix it', (_name, line) => {
    const { problems } = parseArtifact(`${line}\n`, 'spec');

    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ code: 'line-target-invalid', severity: 'error' });
    expect(problems[0]?.message).toContain('relative to the root of the repository');
  });

  it('is not read on a Ticket', () => {
    expect(parseArtifact('payments.T1\n\nArea: src/payments/**\n', 'ticket').problems).toEqual([
      expect.objectContaining({ code: 'line-on-wrong-artifact' }),
    ]);
  });
});
