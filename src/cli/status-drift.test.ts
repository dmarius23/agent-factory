import { describe, expect, it } from 'vitest';
import { inventProject } from '../core/index.js';
import { run } from './run.js';

const now = new Date('2026-12-18T09:30:00Z');

/** What `agent-factory status` prints for a shop with a payments Area and the given commits. */
function statusWith(...messages: string[]): string[] {
  const builder = inventProject().feature('payments', {
    spec: 'approved',
    area: 'src/payments/**',
    tickets: [{}],
  });
  for (const message of messages) builder.commit({ message, paths: ['src/payments/pay.ts'] });
  const printed: string[] = [];
  run(
    ['status', '--sample'],
    { print: (line) => printed.push(line), printError: () => undefined },
    {
      sample: builder.build(),
      now,
    },
  );
  return printed;
}

describe('agent-factory status and Drift', () => {
  it('shows the Drift mark beside the Feature status', () => {
    expect(statusWith('Fix rounding')[2]).toBe(
      'payments  Breakdown awaiting approval (Tickets exist) [Drift]',
    );
  });

  it('shows no mark when every commit cites a Ticket of the Feature', () => {
    expect(statusWith('payments.T1 Pay by card')[2]).toBe(
      'payments  Breakdown awaiting approval (Tickets exist)',
    );
  });
});
