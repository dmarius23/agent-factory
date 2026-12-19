import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseArtifact } from './index.js';

const root = new URL('../../', import.meta.url);
const read = (path: string): string => readFileSync(new URL(path, root), 'utf8');

describe('the sample legacy codebase', () => {
  it('has an expected entry-point list that parses with no problem', () => {
    const parsed = parseArtifact(
      read('samples/legacy-invoicing/expected-entry-points.md'),
      'inventory',
    );

    expect(parsed.problems).toEqual([]);
    expect(
      parsed.lines.flatMap((line) =>
        line.kind === 'inventory-row' ? [[line.entryKind, line.feature]] : [],
      ),
    ).toEqual([
      ['route', 'billing'],
      ['route', 'billing'],
      ['route', 'customers'],
      ['screen', 'billing'],
      ['screen', 'customers'],
      ['batch job', 'billing'],
      ['report', 'customers'],
      ['command', 'billing'],
    ]);
  });

  it('is left out of the published package', () => {
    const packed = JSON.parse(
      execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
        cwd: root,
        encoding: 'utf8',
      }),
    ) as { files: { path: string }[] }[];
    const paths = (packed[0]?.files ?? []).map((file) => file.path);

    expect(paths.filter((path) => path.startsWith('samples/'))).toEqual([]);
  });

  it('is left out of the build', () => {
    expect(JSON.parse(read('tsconfig.json')).include).toEqual(['src']);
  });
});
