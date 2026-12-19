import { describe, expect, it } from 'vitest';
import { inventProject } from '../index.js';
import type { InventedProject, ProjectBuilder } from '../index.js';
import { run } from './run.js';

const EXTRACTED = 'Extracted from legacy-billing@4f2a9c1 (src/Invoices)';

function agentFactory(project: InventedProject, ...args: string[]) {
  const printed: string[] = [];
  const errors: string[] = [];
  const exitCode = run(
    ['status', ...args, '--sample'],
    { print: (line) => printed.push(line), printError: (line) => errors.push(line) },
    { sample: project },
  );
  return { exitCode, printed, errors };
}

/** Three Features: payments with entry points, billing extracted with none, returns written with none. */
function migration(): ProjectBuilder {
  return inventProject()
    .feature('payments', {
      spec: 'approved',
      userStories: [{ tracesTo: 'legacy:GET /invoices' }, { tracesTo: 'legacy:POST /invoices' }],
    })
    .feature('billing', { spec: 'approved', source: EXTRACTED })
    .feature('returns', { spec: 'approved' })
    .inventory(
      { name: 'GET /invoices', feature: 'payments' },
      { name: 'POST /invoices', feature: 'payments' },
      { name: 'DELETE /invoices', feature: 'payments', retired: 'Replaced by archiving' },
      { name: 'NightlyBilling job', kind: 'batch job', feature: 'payments' },
      { name: 'InvoiceListScreen', kind: 'screen' },
    );
}

const coverageLines = (printed: string[]) =>
  printed.filter((line) => line.includes('Coverage') || line.includes('coverage'));

describe('agent-factory status with coverage', () => {
  it('shows the numbers of a Feature, Unknown for an extracted Spec and Not applicable for a written one', () => {
    const { printed } = agentFactory(migration().build());

    expect(printed.filter((line) => /^\S|Coverage:/.test(line)).slice(1)).toEqual([
      expect.stringMatching(/^payments /),
      '  Coverage: 3 of 4 entry points covered or retired, 1 retired, 1 gap (75%)',
      expect.stringMatching(/^billing /),
      '  Coverage: Unknown (no entry points assigned to it)',
      expect.stringMatching(/^returns /),
      '  Coverage: Not applicable',
      expect.stringMatching(/^Coverage of the project/),
    ]);
  });

  it('shows the project number with the Unknown Features left out, and the unassigned entry points apart', () => {
    const { printed } = agentFactory(migration().build());

    expect(
      printed.slice(
        printed.indexOf('Coverage of the project: 3 of 4 entry points covered or retired (75%)'),
      ),
    ).toEqual([
      'Coverage of the project: 3 of 4 entry points covered or retired (75%)',
      '  Left out, Unknown: billing',
      '  Not assigned to a Feature: 1 entry point',
    ]);
  });

  it('marks the result as provisional while the inventory is not confirmed', () => {
    const { printed } = agentFactory(migration().unconfirmedInventory().build());

    expect(coverageLines(printed)).toEqual([
      '  Coverage: 3 of 4 entry points covered or retired, 1 retired, 1 gap (75%), provisional',
      '  Coverage: Unknown (no entry points assigned to it), provisional',
      '  Coverage: Not applicable, provisional',
      'Coverage of the project: 3 of 4 entry points covered or retired (75%), provisional',
    ]);
  });

  it('shows an entry point in draft apart from the covered ones', () => {
    const project = inventProject()
      .feature('payments', {
        spec: 'submitted',
        userStories: [{ tracesTo: 'legacy:GET /invoices' }],
      })
      .inventory({ name: 'GET /invoices', feature: 'payments' })
      .build();

    expect(coverageLines(agentFactory(project).printed)).toContain(
      '  Coverage: 0 of 1 entry points covered or retired, 1 in draft, 0 gaps (0%)',
    );
  });

  it('prints nothing about coverage for a project without an inventory, and exits with 0', () => {
    const project = inventProject().feature('payments', { spec: 'approved' }).build();
    const { exitCode, printed } = agentFactory(project);

    expect(exitCode).toBe(0);
    expect(coverageLines(printed)).toEqual([]);
  });

  it('shows the coverage of the Feature, and not that of the project, for one Feature', () => {
    const { printed } = agentFactory(migration().build(), 'payments');

    expect(coverageLines(printed)).toEqual([
      '  Coverage: 3 of 4 entry points covered or retired, 1 retired, 1 gap (75%)',
    ]);
  });
});

describe('agent-factory status --json with coverage', () => {
  it('gives the coverage of the Features and of the project in the snapshot', () => {
    const { printed } = agentFactory(migration().build(), '--json');

    const snapshot = JSON.parse(printed[0] ?? '');
    expect(snapshot.coverage).toMatchObject({
      covered: 2,
      retired: 1,
      gaps: 1,
      total: 4,
      percent: 75,
      unknownFeatures: ['billing'],
      provisional: false,
      unassigned: { count: 1 },
    });
    expect(snapshot.features[0].findings[0]).toMatchObject({
      by: 'coverage',
      content: {
        state: 'counted',
        gaps: 1,
        gapList: [{ name: 'NightlyBilling job', kind: 'batch job' }],
      },
    });
  });

  it('leaves coverage out for a project without an inventory', () => {
    const project = inventProject().feature('payments', { spec: 'approved' }).build();
    const snapshot = JSON.parse(agentFactory(project, '--json').printed[0] ?? '');

    expect(snapshot.coverage).toBeUndefined();
  });
});
