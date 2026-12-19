import { describe, expect, it } from 'vitest';
import { parseArtifact } from './index.js';

const EXTRACTED =
  'Source: Extracted from legacy-billing@4f2a9c1 (src/Invoices, src/Jobs/NightlyBilling.cs); Operations manual v3, chapter 4';

describe('the Source line of a Spec', () => {
  it('reads a written Spec', () => {
    const parsed = parseArtifact(
      'Feature: payments\nSource: Written. From the map of the shop.\n',
      'spec',
    );

    expect(parsed.lines).toEqual([
      {
        kind: 'source',
        origin: 'written',
        repositories: [],
        documents: [],
        place: { line: 2, column: 1, length: 42 },
      },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  it('reads an extracted Spec: each repository with its commit and paths, and each document', () => {
    const parsed = parseArtifact(`Feature: payments\n${EXTRACTED}\n`, 'spec');

    expect(parsed.lines).toEqual([
      {
        kind: 'source',
        origin: 'extracted',
        repositories: [
          {
            name: 'legacy-billing',
            commit: '4f2a9c1',
            paths: ['src/Invoices', 'src/Jobs/NightlyBilling.cs'],
          },
        ],
        documents: ['Operations manual v3, chapter 4'],
        place: { line: 2, column: 1, length: 121 },
      },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  it('reads in full a line with several repositories and documents', () => {
    const parsed = parseArtifact(
      'Source: Extracted from legacy-billing@4f2a9c1 (src/Invoices); legacy-web@9b8e7d6 (Pages/Checkout, Pages/Cart); Operations manual v3; Release notes 2019\n',
      'spec',
    );

    expect(parsed.lines).toMatchObject([
      {
        kind: 'source',
        origin: 'extracted',
        repositories: [
          { name: 'legacy-billing', commit: '4f2a9c1', paths: ['src/Invoices'] },
          { name: 'legacy-web', commit: '9b8e7d6', paths: ['Pages/Checkout', 'Pages/Cart'] },
        ],
        documents: ['Operations manual v3', 'Release notes 2019'],
      },
    ]);
  });

  it('reads a repository without paths, and a repository name with a slash', () => {
    const parsed = parseArtifact('Source: Extracted from acme/legacy-shop@a1b2c3d4\n', 'spec');

    expect(parsed.lines).toMatchObject([
      {
        origin: 'extracted',
        repositories: [{ name: 'acme/legacy-shop', commit: 'a1b2c3d4', paths: [] }],
        documents: [],
      },
    ]);
  });

  it('reads the Source row of a header table', () => {
    const spec = [
      '| Feature | `payments` |',
      '| --- | --- |',
      '| Source | Extracted from legacy-billing@4f2a9c1 (src/Invoices); Operations manual v3 |',
    ].join('\n');

    const parsed = parseArtifact(spec, 'spec');

    expect(parsed.lines).toEqual([
      {
        kind: 'source',
        origin: 'extracted',
        repositories: [{ name: 'legacy-billing', commit: '4f2a9c1', paths: ['src/Invoices'] }],
        documents: ['Operations manual v3'],
        place: { line: 3, column: 3, length: 83 },
      },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  it('reads the Source row of a table that is written, whatever follows the word', () => {
    const parsed = parseArtifact('| Source | Written. Synthesised from the map. |\n', 'spec');

    expect(parsed.lines).toMatchObject([{ kind: 'source', origin: 'written' }]);
  });

  it.each([
    ['Source: Imported from the old wiki', '"Imported from the old wiki"'],
    ['Source: Extractedfrom somewhere', '"Extractedfrom somewhere"'],
    ['| Source | The old wiki |', '"The old wiki"'],
  ])('reports a Source line that starts with neither word: %s', (written, quoted) => {
    const parsed = parseArtifact(`${written}\n`, 'spec');

    expect(parsed.lines).toEqual([]);
    expect(parsed.problems).toMatchObject([
      {
        code: 'source-line-unreadable',
        severity: 'warning',
        message: expect.stringContaining(quoted),
      },
    ]);
    expect(parsed.problems[0]?.message).toContain('neither "Written" nor "Extracted"');
  });

  it.each(['Source: Extracted', 'Source: Extracted from'])(
    'reports an extracted Source line that names nothing it was read from: %s',
    (written) => {
      const parsed = parseArtifact(`${written}\n`, 'spec');

      expect(parsed.lines).toMatchObject([
        { kind: 'source', origin: 'extracted', repositories: [] },
      ]);
      expect(parsed.problems).toMatchObject([
        { code: 'source-extracted-without-origin', severity: 'warning' },
      ]);
      expect(parsed.problems[0]?.message).toContain('legacy-billing@4f2a9c1 (src/Invoices)');
    },
  );

  it('does not report a written Source line that names nothing', () => {
    expect(parseArtifact('Source: Written\n', 'spec').problems).toEqual([]);
  });

  it('is not read on a Ticket, where it is ordinary text', () => {
    const parsed = parseArtifact('payments.T3\n\nSource: The old wiki\n', 'ticket');

    expect(parsed.lines).toEqual([]);
    expect(parsed.problems).toEqual([]);
  });

  it('ignores a Source line inside a code block', () => {
    const parsed = parseArtifact('```\nSource: Written\n```\n', 'spec');

    expect(parsed.lines).toEqual([]);
  });

  it('reports a Source line without a value, like any line without a target', () => {
    const parsed = parseArtifact('Source:\n', 'spec');

    expect(parsed.problems).toMatchObject([{ code: 'line-target-missing' }]);
  });
});
