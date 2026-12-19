import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from '../core/index.js';
import { parseArtifact } from './index.js';

const root = new URL('../../', import.meta.url);
const read = (path: string): string => readFileSync(new URL(path, root), 'utf8');

const skill = read('skills/extract-spec/SKILL.md');
const section = (from: string, to: string): string =>
  skill.slice(skill.indexOf(from), skill.indexOf(to));
const ask = section('### 2. Ask', '### 3.');
const plan = section('### 4. Plan', '### 5.');
const write = section('### 6. Write', '### 7.');
const report = section('### 8. Report', '## Second run');
const example = /```spec\n([\s\S]*?)```/.exec(skill)?.[1] ?? '';

describe('the skill /extract-spec in a project that has an inventory', () => {
  it.each([
    [
      'lets the person give entry points instead of paths',
      ask,
      'may give the legacy code as entry points instead of paths',
    ],
    [
      'reads the files in the Where in the code column of the entry points it is given',
      ask,
      'the Where in the code column',
    ],
    [
      'writes the names exactly as the inventory spells them',
      plan,
      'exactly as the inventory spells them',
    ],
    [
      'adds a Traces to line for the entry points each User story covers',
      plan,
      '`Traces to: legacy:<entry point>` line for the entry points it covers',
    ],
    [
      'lists the entry points assigned to the Feature that no User story covers',
      report,
      'the entry points assigned to the Feature that no User story covers',
    ],
  ])('%s', (_behaviour, text, wording) => {
    expect(text).toContain(wording);
  });

  it('shows a Traces to line in the example Spec that the parser reads without a problem', () => {
    const parsed = parseArtifact(example, 'spec');

    expect(example).toContain('Traces to: legacy:GET /invoices');
    expect(parsed.problems).toEqual([]);
  });
});

describe('the skill /extract-spec in a project without an inventory', () => {
  it.each([
    [
      'adds no Traces to line',
      plan,
      'When the project has no inventory, add no `Traces to: legacy:` line and say nothing about coverage',
    ],
    [
      'reports nothing about coverage',
      report,
      'Without an inventory, leave out Not covered and say nothing about coverage',
    ],
  ])('%s', (_behaviour, text, wording) => {
    expect(text).toContain(wording);
  });
});

describe('the skill /extract-spec and the Area of the Feature', () => {
  it.each([
    [
      'proposes the Area as path patterns of the new code',
      write,
      'path patterns relative to the root of the repository',
    ],
    [
      'calls the layout clear when one folder or module of the new code is named for the Feature',
      write,
      'a folder or a module of the new code that is named for the Feature',
    ],
    [
      'leaves the line out when the layout is not clear, and says so in the report',
      write,
      'Otherwise leave the line out',
    ],
    ['does not invent an Area', write, 'never invent a path that is not in the project'],
    [
      'says in the report whether it added the Area or left it out',
      report,
      'the Area you added, or that you left it out and why',
    ],
  ])('%s', (_behaviour, text, wording) => {
    expect(text).toContain(wording);
  });

  it('shows an example Spec with an Area line that the parser reads without a problem', () => {
    const parsed = parseArtifact(example, 'spec');

    expect(example).toMatch(/^Area: src\/payments\/\*\*$/m);
    expect(parsed.problems).toEqual([]);
    expect(parsed.lines.map((line) => line.kind)).toContain('area');
  });
});

describe('the extracted Spec of the sample legacy codebase, checked by hand in the skill and by code here', () => {
  const inventory = read('samples/legacy-invoicing/expected-entry-points.md');
  const billing = [
    'GET /invoices',
    'POST /invoices/{id}/pay',
    'InvoiceListScreen',
    'NightlyBilling job',
    'ArchiveInvoicesCommand',
  ];
  const spec = [
    'Feature: billing',
    'Source: Extracted from legacy-invoicing@4f2a9c1 (src); Old system document v1',
    'Area: src/billing/**',
    '',
    '## User stories',
    '',
    ...billing.flatMap((name, index) => [
      `${index + 1}. S${index + 1}: As a clerk, I want ${name} to work, so that invoices get paid.`,
      '   Evidence: samples/legacy-invoicing/src/Web/InvoicesController.cs',
      `   Traces to: legacy:${name}`,
    ]),
  ].join('\n');

  function billingState(specState: 'submitted' | 'approved') {
    const project = inventProject().feature('billing', { spec: specState }).build();
    const [stored] = project.sources.specStore.specs;
    if (stored === undefined) throw new Error('the invented project has no Spec');
    stored.text = spec;
    project.sources.specStore.inventory = {
      text: inventory,
      version: '1',
      link: 'https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/1003',
    };
    const snapshot = buildProjectSnapshot({ ...project, now: new Date('2026-12-18T09:30:00Z') });
    return snapshot.features
      .find(({ name }) => name === 'billing')
      ?.findings?.find(({ by }) => by === 'coverage')?.content;
  }

  it.each([
    ['submitted', 'in-draft'],
    ['approved', 'covered'],
  ] as const)('shows the entry points of billing as %s when the Spec is %s', (specState, state) => {
    expect(billingState(specState)).toMatchObject({
      total: 5,
      entryPoints: billing.map((name) => ({ name, state })),
    });
  });
});
