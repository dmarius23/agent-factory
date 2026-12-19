import { describe, expect, it } from 'vitest';
import { createParser, parseArtifact } from './index.js';

const SPEC = (lines: string): string =>
  `Feature: billing\n\n## User stories\n\n- S1: As an SME, I want invoices numbered.\n${lines}\n- S2: As an SME, I want invoices sent.\n`;

describe('the Evidence line under a User story', () => {
  it('reads one piece of evidence, with the number of its User story', () => {
    const parsed = parseArtifact(SPEC('  Evidence: src/Invoices/Numbering.cs'), 'spec');

    expect(parsed.lines).toEqual([
      {
        kind: 'evidence',
        userStory: 1,
        pieces: [
          { value: 'src/Invoices/Numbering.cs', place: { line: 6, column: 13, length: 25 } },
        ],
        place: { line: 6, column: 3, length: 35 },
      },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  it('reads several pieces of evidence separated by semicolons, all of them', () => {
    const parsed = parseArtifact(
      SPEC('  Evidence: src/Invoices/Numbering.cs; Operations manual v3, chapter 4 ; src/Jobs'),
      'spec',
    );

    expect(parsed.lines).toMatchObject([
      {
        kind: 'evidence',
        userStory: 1,
        pieces: [
          { value: 'src/Invoices/Numbering.cs' },
          { value: 'Operations manual v3, chapter 4' },
          { value: 'src/Jobs' },
        ],
      },
    ]);
  });

  it('reports a piece that is missing, with how to write the line', () => {
    const parsed = parseArtifact(SPEC('  Evidence: src/Jobs;;'), 'spec');

    expect(parsed.problems).toMatchObject([
      {
        code: 'line-target-missing',
        severity: 'error',
        message: expect.stringContaining('Evidence:'),
      },
      { code: 'line-target-missing', severity: 'error' },
    ]);
  });

  it('reports a line that stands under no User story', () => {
    const parsed = parseArtifact(
      'Evidence: src/Jobs\n\n- S1: As an SME, I want invoices.\n',
      'spec',
    );

    expect(parsed.lines).toEqual([]);
    expect(parsed.problems).toMatchObject([
      { code: 'user-story-line-without-user-story', severity: 'error' },
    ]);
  });

  it('is not read on a Ticket, and is not reported there either', () => {
    const parsed = parseArtifact('billing.T1\n\nEvidence: src/Jobs\n', 'ticket');

    expect(parsed.lines).toEqual([]);
    expect(parsed.problems).toEqual([]);
  });
});

describe.each([
  { key: 'Open', kind: 'open' },
  { key: 'Decided by', kind: 'decided-by' },
] as const)('the $key line under a User story', ({ key, kind }) => {
  it('reads the Question it names, with the number of its User story', () => {
    const parsed = parseArtifact(SPEC(`  ${key}: billing.Q3`), 'spec');

    expect(parsed.lines).toMatchObject([
      {
        kind,
        userStory: 1,
        targets: [{ id: 'billing.Q3', feature: 'billing', number: 3 }],
      },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  it('reads the Question ID without leading zeros', () => {
    const parsed = parseArtifact(SPEC(`  ${key}: billing.Q03`), 'spec');

    expect(parsed.lines).toMatchObject([{ kind, targets: [{ id: 'billing.Q3' }] }]);
  });

  it('reports a target that is not a Question ID, with how to write it', () => {
    const parsed = parseArtifact(SPEC(`  ${key}: the rounding rule`), 'spec');

    expect(parsed.lines).toMatchObject([{ kind, targets: [] }]);
    expect(parsed.problems).toMatchObject([
      {
        code: 'question-line-target-invalid',
        severity: 'error',
        message: expect.stringContaining('"billing.Q3"'),
      },
    ]);
  });

  it('reports a line that stands under no User story', () => {
    const parsed = parseArtifact(`${key}: billing.Q3\n`, 'spec');

    expect(parsed.problems).toMatchObject([
      { code: 'user-story-line-without-user-story', severity: 'error' },
    ]);
  });

  it('is reported as a near miss when the colon is missing', () => {
    const parsed = parseArtifact(SPEC(`  ${key} billing.Q3`), 'spec');

    expect(parsed.problems).toMatchObject([{ code: 'line-colon-missing', severity: 'warning' }]);
  });
});

describe('the lines of an extracted Spec and a parser with registered lines', () => {
  it('are known to a parser created apart', () => {
    const parser = createParser();

    const parsed = parser.parseArtifact(SPEC('  Evidence: src/Jobs'), 'spec');

    expect(parsed.lines).toMatchObject([{ kind: 'evidence' }]);
  });

  it('cannot be registered again under the same key', () => {
    expect(() =>
      createParser().registerLine({
        key: 'Evidence',
        artifacts: ['spec'],
        valueForm: '<file>',
        separator: ';',
      }),
    ).toThrow('already exists');
  });
});
