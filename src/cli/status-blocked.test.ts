import { describe, expect, it } from 'vitest';
import { run } from './run.js';

/** What `agent-factory status <feature>` prints about a Feature of the sample project, under the two lines that open every run. */
function statusOf(feature: string): string[] {
  const printed: string[] = [];
  run(['status', feature, '--sample'], {
    print: (line) => printed.push(line),
    printError: () => undefined,
  });
  return printed.slice(2);
}

describe('agent-factory status <feature> and Blocked', () => {
  it('shows the Blocked mark beside the Feature status, and what the Feature waits for', () => {
    expect(statusOf('returns').slice(0, 3)).toEqual([
      'returns  Spec in progress [Blocked]',
      '  Acts next: Spec approver Ana Pop (waits on people)',
      '  Waits for payments at spec-approved (Spec awaiting approval)',
    ]);
  });

  it('does not mark a Feature whose dependencies are met', () => {
    expect(statusOf('customers')[0]).toBe('customers  Breakdown awaiting approval (Tickets exist)');
  });

  it('names the Features that wait for a Feature', () => {
    expect(statusOf('payments').slice(0, 3)).toEqual([
      'payments  Spec awaiting approval',
      '  Acts next: Spec approver Ana Pop (waits on people)',
      '  Waited for by returns',
    ]);
  });
});
