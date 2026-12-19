import { describe, expect, it } from 'vitest';
import { inventProject } from '../core/index.js';
import { run } from './run.js';

describe('agent-factory status when a source cannot be read', () => {
  it('names the source and the reason, and shows Unknown for what needs it', () => {
    const project = inventProject()
      .feature('payments', { spec: 'submitted' })
      .feature('customers', { spec: 'approved', breakdown: 'approved', tickets: [{}] })
      .build();
    project.sources.unreadable = [{ source: 'code', reason: 'GitHub answered 503.' }];
    const printed: string[] = [];

    const exitCode = run(
      ['status', '--sample'],
      { print: (line) => printed.push(line), printError: () => {} },
      { sample: project },
    );

    expect(exitCode).toBe(0);
    expect(printed).toEqual([
      'Sample project: invented data that ships with agent-factory.',
      'Note: the code could not be read: GitHub answered 503. What needs it shows Unknown.',
      '',
      'payments   Spec awaiting approval',
      '  Acts next: Spec approver Ana Pop (waits on people)',
      'customers  Unknown (0 of 1 Tickets done)',
      '  Acts next: nobody',
      '  customers.T1  Unknown  Part 1 of customers',
    ]);
  });

  it('says that it cannot tell whether a dependency is met, and does not mark the Feature Blocked', () => {
    const project = inventProject()
      .feature('payments', { spec: 'approved' })
      .feature('invoices', { spec: 'submitted', dependsOn: ['payments@spec-approved'] })
      .build();
    project.sources.unreadable = [{ source: 'approvals', reason: 'The store timed out.' }];
    const printed: string[] = [];

    run(
      ['status', '--sample'],
      { print: (line) => printed.push(line), printError: () => {} },
      { sample: project },
    );

    expect(printed.slice(3)).toEqual([
      'payments  Unknown',
      '  Acts next: nobody',
      'invoices  Unknown',
      '  Acts next: nobody',
      '  Cannot tell whether payments reached spec-approved: its Feature status is Unknown',
    ]);
  });
});
