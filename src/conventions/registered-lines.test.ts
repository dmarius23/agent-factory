import { describe, expect, it } from 'vitest';
import { createParser, parseArtifact } from './index.js';
import type { ArtifactKind, LineDefinition, ProblemCode } from './index.js';

/** Invented lines, so that these tests depend on no other Feature. */
const REVIEWED_BY: LineDefinition = {
  key: 'Reviewed by',
  artifacts: ['ticket', 'spec'],
  valueForm: '<first name>, <first name>',
  separator: ',',
  check: (target) =>
    /^[A-Z][a-z]+$/.test(target)
      ? undefined
      : 'is not a first name. Name each reviewer by first name, such as "Ana".',
};

const SEEN_IN: LineDefinition = {
  key: 'Seen in',
  artifacts: ['spec'],
  valueForm: '<place>; <place>',
  separator: ';',
};

const MOOD: LineDefinition = {
  key: 'Mood',
  artifacts: ['question'],
  valueForm: '<a few words>',
  separator: 'none',
};

describe('a line that another Feature registers', () => {
  it('is returned among the lines of an artifact it was registered for', () => {
    const parser = createParser();
    parser.registerLine(REVIEWED_BY);

    const parsed = parser.parseArtifact('payments.T3\n\nReviewed by: Ana, Ion\n', 'ticket');

    expect(parsed.lines).toEqual([
      {
        kind: 'registered',
        key: 'Reviewed by',
        targets: [
          { value: 'Ana', place: { line: 3, column: 14, length: 3 } },
          { value: 'Ion', place: { line: 3, column: 19, length: 3 } },
        ],
        place: { line: 3, column: 1, length: 21 },
      },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  it('is returned next to the lines and IDs the parser reads anyway', () => {
    const parser = createParser();
    parser.registerLine(REVIEWED_BY);

    const parsed = parser.parseArtifact(
      'payments.T3\nTraces to: payments/S3\nReviewed by: Ana',
      'ticket',
    );

    expect(parsed.ids.map((id) => id.id)).toEqual(['payments.T3', 'payments/S3']);
    expect(parsed.lines.map((line) => line.kind)).toEqual(['traces-to', 'registered']);
  });

  it('is unknown to a parser it was not registered with', () => {
    createParser().registerLine(REVIEWED_BY);

    const parsed = createParser().parseArtifact('payments.T3\n\nReviewed by: Ana, Ion\n', 'ticket');

    expect(parsed.lines).toEqual([]);
  });

  it('is unknown to the parser that reads the lines of the conventions only', () => {
    createParser().registerLine(REVIEWED_BY);

    const parsed = parseArtifact('payments.T3\n\nReviewed by: Ana, Ion\n', 'ticket');

    expect(parsed.lines).toEqual([]);
  });

  it('takes its targets between semicolons when it is registered so', () => {
    const parser = createParser();
    parser.registerLine(SEEN_IN);

    const parsed = parser.parseArtifact('Seen in: Manual v3, chapter 4; src/Invoices', 'spec');

    expect(parsed.lines).toEqual([
      {
        kind: 'registered',
        key: 'Seen in',
        targets: [
          { value: 'Manual v3, chapter 4', place: { line: 1, column: 10, length: 20 } },
          { value: 'src/Invoices', place: { line: 1, column: 32, length: 12 } },
        ],
        place: { line: 1, column: 1, length: 43 },
      },
    ]);
  });

  it('takes its whole value as one target when it is registered so', () => {
    const parser = createParser();
    parser.registerLine(MOOD);

    const parsed = parser.parseArtifact('payments.Q2\nMood: calm, for now; ask again', 'question');

    expect(parsed.lines).toEqual([
      {
        kind: 'registered',
        key: 'Mood',
        targets: [{ value: 'calm, for now; ask again', place: { line: 2, column: 7, length: 24 } }],
        place: { line: 2, column: 1, length: 30 },
      },
    ]);
  });

  it('names the User story it stands under in a Spec', () => {
    const parser = createParser();
    parser.registerLine(REVIEWED_BY);
    const spec = [
      'Reviewed by: Ana',
      '',
      '1. S1: As a customer, I want a receipt.',
      '2. S2: As a customer, I want a refund.',
      '   Reviewed by: Ion',
    ].join('\n');

    const parsed = parser.parseArtifact(spec, 'spec');

    expect(parsed.lines).toEqual([
      {
        kind: 'registered',
        key: 'Reviewed by',
        targets: [{ value: 'Ana', place: { line: 1, column: 14, length: 3 } }],
        place: { line: 1, column: 1, length: 16 },
      },
      {
        kind: 'registered',
        key: 'Reviewed by',
        userStory: 2,
        targets: [{ value: 'Ion', place: { line: 5, column: 17, length: 3 } }],
        place: { line: 5, column: 4, length: 16 },
      },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  it('has each target checked the way it was registered', () => {
    const parser = createParser();
    parser.registerLine(REVIEWED_BY);

    const parsed = parser.parseArtifact('payments.T3\nReviewed by: Ana, the whole team', 'ticket');

    expect(parsed.lines).toEqual([
      expect.objectContaining({ targets: [expect.objectContaining({ value: 'Ana' })] }),
    ]);
    expect(parsed.problems).toEqual([
      {
        code: 'line-target-invalid',
        severity: 'error',
        message:
          '"the whole team" is not a first name. Name each reviewer by first name, such as "Ana".',
        place: { line: 2, column: 19, length: 14 },
      },
    ]);
  });

  it('is reported when it names no target', () => {
    const parser = createParser();
    parser.registerLine(MOOD);

    const parsed = parser.parseArtifact('payments.Q2\nMood:', 'question');

    expect(parsed.problems).toEqual([
      {
        code: 'line-target-missing',
        severity: 'error',
        message:
          'A target is missing on this "Mood:" line. Write the line as "Mood: <a few words>", or remove it.',
        place: { line: 2, column: 6, length: 0 },
      },
    ]);
  });

  it('is not read inside code', () => {
    const parser = createParser();
    parser.registerLine(REVIEWED_BY);

    const parsed = parser.parseArtifact('payments.T3\n\n```\nReviewed by: Ana\n```', 'ticket');

    expect(parsed.lines).toEqual([]);
  });
});

describe('text that is almost a registered line', () => {
  const nearMisses: { name: string; line: string; code: ProblemCode; length: number }[] = [
    { name: 'other capitals', line: 'reviewed By: Ana', code: 'line-key-capitals', length: 11 },
    { name: 'a misspelled key', line: 'Reviewed bye: Ana', code: 'line-key-misspelled', length: 12 },
    { name: 'a key in bold', line: '**Reviewed by:** Ana', code: 'line-key-emphasis', length: 16 },
    { name: 'no colon', line: 'Reviewed by Ana, Ion', code: 'line-colon-missing', length: 11 },
    { name: 'no space after the colon', line: 'Reviewed by:Ana', code: 'line-space-missing', length: 12 },
    { name: 'a space before the colon', line: 'Reviewed by : Ana', code: 'line-space-before-colon', length: 13 },
  ];

  it.each(nearMisses)('is reported when it has $name', ({ line, code, length }) => {
    const parser = createParser();
    parser.registerLine(REVIEWED_BY);

    const parsed = parser.parseArtifact(`payments.T3\n\n${line}`, 'ticket');

    expect(parsed.lines).toEqual([]);
    expect(parsed.problems).toEqual([
      expect.objectContaining({ code, severity: 'warning', place: { line: 3, column: 1, length } }),
    ]);
  });

  it('is reported with the way the line was registered to be written', () => {
    const parser = createParser();
    parser.registerLine(REVIEWED_BY);

    const parsed = parser.parseArtifact('payments.T3\n\nreviewed By: Ana', 'ticket');

    expect(parsed.problems.map((problem) => problem.message)).toEqual([
      '"reviewed By" looks like the line "Reviewed by:", but the capitals of its key differ. Write the line as "Reviewed by: <first name>, <first name>".',
    ]);
  });

  it('is left alone when no target that passes the check follows the key without its colon', () => {
    const parser = createParser();
    parser.registerLine(REVIEWED_BY);

    const parsed = parser.parseArtifact(
      'payments.T3\n\nReviewed by the whole team last week.',
      'ticket',
    );

    expect(parsed.problems).toEqual([]);
  });

  it('is left alone when the line has no check and the key has no colon, as in a sentence', () => {
    const parser = createParser();
    parser.registerLine(SEEN_IN);

    const parsed = parser.parseArtifact('Seen in the manual, on page 4.', 'spec');

    expect(parsed.problems).toEqual([]);
  });

  it('is reported for a misspelled key also when the line has no check', () => {
    const parser = createParser();
    parser.registerLine(SEEN_IN);

    const parsed = parser.parseArtifact('Seen inn: the manual', 'spec');

    expect(parsed.problems).toEqual([
      expect.objectContaining({
        code: 'line-key-misspelled',
        place: { line: 1, column: 1, length: 8 },
      }),
    ]);
  });
});

describe('a registered line on a kind of artifact it was not registered for', () => {
  const misplaced: {
    definition: LineDefinition;
    kind: ArtifactKind;
    text: string;
    message: string;
    length: number;
  }[] = [
    {
      definition: REVIEWED_BY,
      kind: 'question',
      text: 'payments.Q2\nReviewed by: Ana',
      message:
        'The line "Reviewed by:" is not read on a Question. Write it on a Ticket or in a Spec, or remove it here.',
      length: 16,
    },
    {
      definition: REVIEWED_BY,
      kind: 'feature-record',
      text: 'Feature: payments\nReviewed by: Ana',
      message:
        'The line "Reviewed by:" is not read on a Feature record. Write it on a Ticket or in a Spec, or remove it here.',
      length: 16,
    },
    {
      definition: SEEN_IN,
      kind: 'ticket',
      text: 'payments.T3\nSeen in: the manual',
      message:
        'The line "Seen in:" is not read on a Ticket. Write it in a Spec, or remove it here.',
      length: 19,
    },
    {
      definition: MOOD,
      kind: 'requirements-list',
      text: '- REQ-1: Invoices.\nMood: calm',
      message:
        'The line "Mood:" is not read in the requirements list. Write it on a Question, or remove it here.',
      length: 10,
    },
  ];

  it.each(misplaced)('is a problem: $definition.key in a $kind', ({ definition, kind, text, message, length }) => {
    const parser = createParser();
    parser.registerLine(definition);

    const parsed = parser.parseArtifact(text, kind);

    expect(parsed.lines).toEqual([]);
    expect(parsed.problems).toEqual([
      {
        code: 'line-on-wrong-artifact',
        severity: 'error',
        message,
        place: { line: 2, column: 1, length },
      },
    ]);
  });
});

describe('a registered line in a commit message', () => {
  it('is no problem, because a commit message is not written by the conventions', () => {
    const parser = createParser();
    parser.registerLine(REVIEWED_BY);

    const parsed = parser.parseArtifact('payments.T3 Refund an invoice\n\nReviewed by: Ana', 'commit-message');

    expect(parsed.lines).toEqual([]);
    expect(parsed.problems).toEqual([]);
  });
});

describe('registering a line whose key already exists', () => {
  it('is refused for a key that was registered before', () => {
    const parser = createParser();
    parser.registerLine(REVIEWED_BY);

    expect(() => parser.registerLine({ ...REVIEWED_BY, artifacts: ['question'] })).toThrow(
      'Cannot register the line "Reviewed by:": the line "Reviewed by:" already exists.',
    );
  });

  it('is refused for a key that differs from an existing one only in its capitals', () => {
    const parser = createParser();
    parser.registerLine(REVIEWED_BY);

    expect(() => parser.registerLine({ ...REVIEWED_BY, key: 'Reviewed By' })).toThrow(
      'Cannot register the line "Reviewed By:": the line "Reviewed by:" already exists.',
    );
  });

  it.each(['Feature', 'Traces to', 'Depends on'])(
    'is refused for %s, a line of the conventions themselves',
    (key) => {
      expect(() => createParser().registerLine({ ...REVIEWED_BY, key })).toThrow(
        `Cannot register the line "${key}:": the line "${key}:" already exists.`,
      );
    },
  );

  it('leaves the parser reading the line as it was registered first', () => {
    const parser = createParser();
    parser.registerLine(REVIEWED_BY);
    try {
      parser.registerLine({ ...REVIEWED_BY, artifacts: ['question'] });
    } catch {
      // The refusal is the subject of the tests above.
    }

    const parsed = parser.parseArtifact('payments.T3\nReviewed by: Ana', 'ticket');

    expect(parsed.lines.map((line) => line.kind)).toEqual(['registered']);
  });
});

describe('registering a line whose key is one letter away from an existing key', () => {
  it.each([
    { key: 'Trace to', existing: 'Traces to' },
    { key: 'Depend on', existing: 'Depends on' },
    { key: 'Features', existing: 'Feature' },
  ])('is refused for $key, which a misspelled $existing could not be told from', ({ key, existing }) => {
    expect(() => createParser().registerLine({ ...REVIEWED_BY, key })).toThrow(
      `Cannot register the line "${key}:": it is one letter away from the line "${existing}:", so a misspelled key could not be told from it.`,
    );
  });
});

describe('registering a line for no kind of artifact', () => {
  it('is refused', () => {
    expect(() => createParser().registerLine({ ...REVIEWED_BY, artifacts: [] })).toThrow(
      'Cannot register the line "Reviewed by:": it names no kind of artifact to stand on.',
    );
  });
});

describe('registering a line whose key is not written as a key', () => {
  const keys = ['', 'Reviewed by:', 'Reviewed  by', 'Reviewed-by', '2nd review', ' Reviewed by'];

  it.each(keys)('is refused for the key %j', (key) => {
    expect(() => createParser().registerLine({ ...REVIEWED_BY, key })).toThrow(
      `Cannot register the line "${key}:": a key is one or more words of letters with one space between them, such as "Decided by".`,
    );
  });
});
