import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

/** A shop whose payments Feature owns src/payments and whose basket Feature owns src/basket. */
function shop() {
  return inventProject()
    .feature('payments', { spec: 'approved', area: 'src/payments/**' })
    .feature('basket', { spec: 'approved', area: 'src/basket/**, db/*basket*' });
}

describe('unowned code: files on the default branch that lie in no Area', () => {
  it.each([
    [
      'a file outside every Area',
      ['src/payments/pay.ts', 'src/shipping/rates.ts'],
      ['src/shipping/rates.ts'],
    ],
    ['a file in the Area of the second Feature', ['src/basket/add.ts', 'db/0001_basket.sql'], []],
    ['a file at the root', ['setup.sh', 'src/payments/pay.ts'], ['setup.sh']],
  ])('lists %s', (_name, files, unowned) => {
    const project = shop()
      .files(...files)
      .build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.unownedCode?.files ?? []).toEqual(unowned);
  });

  it('asks the code source for the files, and lists nothing when it gives none', () => {
    const project = shop().build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.unownedCode).toBeUndefined();
    expect(snapshot.problems).toEqual([]);
  });

  it('lists nothing when the code source could not be read', () => {
    const project = shop().files('src/shipping/rates.ts').build();
    project.sources.unreadable = [{ source: 'code', reason: 'no network' }];

    expect(buildProjectSnapshot({ ...project, now }).unownedCode).toBeUndefined();
  });

  it.each([
    ['a folder pattern', ['docs/**'], ['README.md', 'src/shipping/rates.ts']],
    ['a file pattern', ['*.md', 'docs/**'], ['src/shipping/rates.ts']],
    [
      'a pattern that matches no file',
      ['vendor/**'],
      ['README.md', 'docs/guide.md', 'src/shipping/rates.ts'],
    ],
  ])('leaves out the files that match %s', (_name, ignoredPaths, unowned) => {
    const project = shop()
      .files('README.md', 'docs/guide.md', 'src/payments/pay.ts', 'src/shipping/rates.ts')
      .build();

    const snapshot = buildProjectSnapshot({ ...project, now, ignoredPaths });

    expect(snapshot.unownedCode?.files ?? []).toEqual(unowned);
  });

  it('is a warning for the project and puts no Drift mark on any Feature', () => {
    const project = shop().files('src/shipping/rates.ts').build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.unownedCode).toEqual({
      files: ['src/shipping/rates.ts'],
      severity: 'warning',
      message: expect.stringContaining('Add the files to the Area') as string,
    });
    expect(snapshot.problems).toEqual([
      {
        code: 'unowned-code',
        severity: 'warning',
        artifact: 'project',
        message: expect.stringContaining('1 file') as string,
        link: 'https://github.com/acme/shop',
      },
    ]);
    expect(snapshot.features.map((feature) => feature.drift)).toEqual([false, false]);
    expect(snapshot.features.map((feature) => feature.findings)).toEqual([undefined, undefined]);
  });

  it('lists the files in the order the code gives them', () => {
    const project = shop().files('z.ts', 'a.ts').build();

    expect(buildProjectSnapshot({ ...project, now }).unownedCode?.files).toEqual(['z.ts', 'a.ts']);
  });
});
