import { describe, expect, it } from 'vitest';
import { run } from './run.js';

/** What `agent-factory status <feature>` prints about the User stories of the Feature. */
function userStoriesPrintedFor(feature: string): string[] {
  const printed: string[] = [];
  run(['status', feature, '--sample'], {
    print: (line) => printed.push(line),
    printError: () => {},
  });
  return printed.slice(
    printed.findIndex((line) => line.startsWith('  User stories')),
    printed.findIndex((line) => line.startsWith('  Questions')),
  );
}

describe('the User stories that agent-factory status <feature> lists', () => {
  it('lists each User story of the Feature with the Tickets that trace to it', () => {
    expect(userStoriesPrintedFor('customers')).toEqual([
      '  User stories:',
      '    customers/S1  As a customer, I want customer accounts, so that the shop works for me.',
      '      Tickets: customers.T1, customers.T2',
    ]);
  });

  it('says that no Ticket traces to a User story yet', () => {
    expect(userStoriesPrintedFor('payments')).toEqual([
      '  User stories:',
      '    payments/S1  As a customer, I want invoices and payments, so that the shop works for me.',
      '      Tickets: none',
    ]);
  });

  it('says that a Feature without a Spec has no User stories', () => {
    expect(userStoriesPrintedFor('returns')).toEqual(['  User stories: none']);
  });
});
