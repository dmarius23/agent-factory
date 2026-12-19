import { describe, expect, it } from 'vitest';
import { run } from './run.js';

/** Runs the command-line tool as `agent-factory <args>` and keeps what it prints. */
function agentFactory(...args: string[]): {
  exitCode: number;
  printed: string[];
  errors: string[];
} {
  const printed: string[] = [];
  const errors: string[] = [];
  const exitCode = run([...args, '--sample'], {
    print: (line) => printed.push(line),
    printError: (line) => errors.push(line),
  });
  return { exitCode, printed, errors };
}

describe('agent-factory status <feature>', () => {
  it('prints who approved the Spec of the Feature and when, and exits with 0', () => {
    const { exitCode, printed, errors } = agentFactory('status', 'customers');

    expect(exitCode).toBe(0);
    expect(errors).toEqual([]);
    expect(printed).toEqual([
      'Sample project: invented data that ships with agent-factory.',
      '',
      'customers  Breakdown awaiting approval (Tickets exist)',
      '  Acts next: breakdown approver Ana Pop (waits on people)',
      '  customers.T1  ready-for-agent  Register a customer',
      '  customers.T2  needs-triage     Let a customer sign in',
      '  Spec: version 1 approved by Ana Pop on 2026-12-03 at 09:00 UTC',
      '  Breakdown: not approved',
      '  User stories:',
      '    customers/S1  As a customer, I want customer accounts, so that the shop works for me.',
      '      Tickets: customers.T1, customers.T2',
      '  Questions: none',
    ]);
  });

  it('says that the Spec is not approved for a Feature whose Spec waits for its first approval', () => {
    const { printed } = agentFactory('status', 'payments');

    expect(printed.slice(2)).toEqual([
      'payments  Spec awaiting approval',
      '  Acts next: Spec approver Ana Pop (waits on people)',
      '  Waited for by returns',
      '  Spec: not approved',
      '  Breakdown: not approved',
      '  User stories:',
      '    payments/S1  As a customer, I want invoices and payments, so that the shop works for me.',
      '      Tickets: none',
      '  Questions: none',
    ]);
  });

  it('prints which version was approved for a Feature whose Spec was edited after its approval', () => {
    const { printed } = agentFactory('status', 'loyalty');

    expect(printed.slice(2)).toEqual([
      'loyalty  Spec awaiting approval',
      '  Acts next: Spec approver Ana Pop (waits on people)',
      '  Spec: version 1 approved by Ana Pop on 2026-12-03 at 09:00 UTC, edited since',
      '  Breakdown: not approved',
      '  User stories:',
      '    loyalty/S1  As a customer, I want loyalty points, so that the shop works for me.',
      '      Tickets: none',
      '  Questions: none',
    ]);
  });

  it('names the Features of the project and exits with 2 for a name that no Feature has', () => {
    const { exitCode, printed, errors } = agentFactory('status', 'paymnts');

    expect(exitCode).toBe(2);
    expect(printed).toEqual([]);
    expect(errors).toEqual([
      '"paymnts" is not a Feature of the project. Its Features are: customers, catalogue, payments, shipping, returns, loyalty, search, basket, checkout, reviews, vouchers.',
    ]);
  });
});
