import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

const EXTRACTED =
  'Extracted from legacy-billing@4f2a9c1 (src/Invoices, src/Jobs/NightlyBilling.cs); Operations manual v3, chapter 4';

function snapshotWithSource(source: string | null) {
  const project = inventProject()
    .feature('billing', {
      spec: 'written',
      source,
      userStories: [{ evidence: 'src/Invoices/Numbering.cs' }],
    })
    .build();
  return buildProjectSnapshot({ ...project, now });
}

describe('whether the Spec of a Feature was extracted or written', () => {
  it('is a fact on the Feature: a written Spec', () => {
    const snapshot = snapshotWithSource('Written. Synthesised from the map of the shop.');

    expect(snapshot.features[0]?.specSource).toEqual({
      origin: 'written',
      repositories: [],
      documents: [],
    });
    expect(snapshot.problems).toEqual([]);
  });

  it('is a fact on the Feature: an extracted Spec with what it was read from', () => {
    const snapshot = snapshotWithSource(EXTRACTED);

    expect(snapshot.features[0]?.specSource).toEqual({
      origin: 'extracted',
      repositories: [
        {
          name: 'legacy-billing',
          commit: '4f2a9c1',
          paths: ['src/Invoices', 'src/Jobs/NightlyBilling.cs'],
        },
      ],
      documents: ['Operations manual v3, chapter 4'],
    });
    expect(snapshot.problems).toEqual([]);
  });

  it('is supplied by the in-memory Spec source: a written Spec unless the project says otherwise', () => {
    const project = inventProject().feature('billing', { spec: 'written' }).build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.features[0]?.specSource?.origin).toBe('written');
  });

  it('is left out while the Feature has no Spec', () => {
    const project = inventProject().feature('billing').build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.features[0]).not.toHaveProperty('specSource');
  });
});

describe('the problems of the Source line of a Spec', () => {
  it('reports a Spec without a Source line as a warning', () => {
    const snapshot = snapshotWithSource(null);

    expect(snapshot.features[0]).not.toHaveProperty('specSource');
    expect(snapshot.problems).toEqual([
      {
        code: 'spec-without-source-line',
        severity: 'warning',
        artifact: 'billing',
        message: expect.stringContaining('"Source:"'),
        link: 'https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/2001',
      },
    ]);
  });

  it('reports a Source line that starts with neither word as a warning, once', () => {
    const snapshot = snapshotWithSource('Imported from the old wiki');

    expect(snapshot.features[0]).not.toHaveProperty('specSource');
    expect(snapshot.problems).toMatchObject([
      {
        code: 'source-line-unreadable',
        severity: 'warning',
        link: 'https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/2001',
      },
    ]);
  });

  it('reports an extracted Spec that names no repository with a commit and no document as a warning', () => {
    const snapshot = snapshotWithSource('Extracted');

    expect(snapshot.features[0]?.specSource?.origin).toBe('extracted');
    expect(snapshot.problems).toMatchObject([
      {
        code: 'source-extracted-without-origin',
        severity: 'warning',
        link: 'https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/2001',
      },
    ]);
  });
});
