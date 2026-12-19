import { describe, expect, it } from 'vitest';
import { inventProject } from '../index.js';
import type { InventedProject, ProjectBuilder } from '../index.js';
import { run } from './run.js';

const EXTRACTED = 'Extracted from legacy-billing@4f2a9c1 (src/Invoices)';

function check(project: InventedProject, ...args: string[]) {
  const printed: string[] = [];
  const errors: string[] = [];
  const exitCode = run(
    ['check', ...args, '--sample'],
    { print: (line) => printed.push(line), printError: (line) => errors.push(line) },
    { sample: project },
  );
  return { exitCode, printed, errors };
}

/** payments has one covered entry point and two gaps; billing is extracted with none; one entry point has no Feature. */
function migration(): ProjectBuilder {
  return inventProject()
    .feature('payments', { spec: 'approved', userStories: [{ tracesTo: 'legacy:GET /invoices' }] })
    .feature('billing', {
      spec: 'approved',
      source: EXTRACTED,
      userStories: [{ evidence: 'src/Invoices' }],
    })
    .inventory(
      { name: 'GET /invoices', feature: 'payments', where: 'src/InvoicesController.cs' },
      { name: 'POST /invoices', feature: 'payments', where: 'src/InvoicesController.cs' },
      {
        name: 'NightlyBilling job',
        kind: 'batch job',
        feature: 'payments',
        where: 'src/NightlyBilling.cs',
      },
      { name: 'InvoiceListScreen', kind: 'screen', where: 'src/InvoiceListScreen.cs' },
    );
}

describe('agent-factory check with coverage', () => {
  it('lists the gaps of each Feature with kind and place, and the unassigned entry points, and exits with 0', () => {
    const { exitCode, printed, errors } = check(migration().build());

    expect(errors).toEqual([]);
    expect(exitCode).toBe(0);
    expect(printed).toEqual([
      'Sample project: invented data that ships with agent-factory.',
      'No problems.',
      '',
      'Gaps, which are warnings and never change the exit code:',
      '  payments: POST /invoices (route, src/InvoicesController.cs)',
      '  payments: NightlyBilling job (batch job, src/NightlyBilling.cs)',
      '',
      'Not assigned to any Feature:',
      '  InvoiceListScreen (screen, src/InvoiceListScreen.cs)',
    ]);
  });

  it('lists the problems of the inventory with the gaps, and the gaps do not change the exit code', () => {
    const project = migration().inventory({ name: 'GET /invoices', feature: 'shipping' }).build();
    const { exitCode, printed } = check(project);

    expect(exitCode).toBe(0);
    expect(printed.filter((line) => line.startsWith('warning:'))).toEqual([
      expect.stringContaining('shipping'),
    ]);
  });

  it('marks the result as provisional while the inventory is not confirmed', () => {
    const { printed } = check(migration().unconfirmedInventory().build());

    expect(printed).toContain(
      'The coverage is provisional: nobody has confirmed the inventory with a Confirmed by: line.',
    );
  });

  it('prints nothing about coverage for a project without an inventory', () => {
    const project = inventProject().feature('payments', { spec: 'approved' }).build();

    expect(check(project).printed).toEqual([
      'Sample project: invented data that ships with agent-factory.',
      'No problems.',
    ]);
  });
});

describe('agent-factory check --json with coverage', () => {
  it('gives the gaps, the unassigned entry points and the numbers as JSON, and exits with 0', () => {
    const { exitCode, printed } = check(migration().build(), '--json');

    expect(exitCode).toBe(0);
    expect(printed).toHaveLength(1);
    const document = JSON.parse(printed[0] ?? '');
    expect(document).toMatchObject({ errors: 0, warnings: 0, problems: [] });
    expect(document.coverage).toMatchObject({
      provisional: false,
      project: { covered: 1, gaps: 2, total: 3, percent: 33, unknownFeatures: ['billing'] },
      features: [
        { feature: 'payments', state: 'counted', gaps: 2 },
        { feature: 'billing', state: 'unknown' },
      ],
      gaps: [
        {
          feature: 'payments',
          name: 'POST /invoices',
          kind: 'route',
          where: 'src/InvoicesController.cs',
        },
        {
          feature: 'payments',
          name: 'NightlyBilling job',
          kind: 'batch job',
          where: 'src/NightlyBilling.cs',
        },
      ],
      unassigned: [
        { name: 'InvoiceListScreen', kind: 'screen', where: 'src/InvoiceListScreen.cs' },
      ],
    });
  });

  it('marks the result as provisional while the inventory is not confirmed', () => {
    const document = JSON.parse(
      check(migration().unconfirmedInventory().build(), '--json').printed[0] ?? '',
    );

    expect(document.coverage.provisional).toBe(true);
  });

  it('says Not applicable and reports nothing for a project without an inventory', () => {
    const project = inventProject().feature('payments', { spec: 'approved' }).build();
    const document = JSON.parse(check(project, '--json').printed[0] ?? '');

    expect(document.coverage).toEqual({ state: 'not-applicable' });
  });
});
