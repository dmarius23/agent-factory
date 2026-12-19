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

describe('agent-factory status', () => {
  it('prints each Feature of the sample project with its Feature status, and its Tickets with their Ticket status, and exits with 0', () => {
    const { exitCode, printed, errors } = agentFactory('status');

    expect(exitCode).toBe(0);
    expect(errors).toEqual([]);
    expect(printed).toEqual([
      'Sample project: invented data that ships with agent-factory.',
      '',
      'customers  Breakdown awaiting approval (Tickets exist)',
      '  Acts next: breakdown approver Ana Pop (waits on people)',
      '  customers.T1  ready-for-agent  Register a customer',
      '  customers.T2  needs-triage     Let a customer sign in',
      'catalogue  Breakdown awaiting approval (no Tickets yet)',
      '  Acts next: Feature owner Ana Pop (waits on people)',
      'payments   Spec awaiting approval',
      '  Acts next: Spec approver Ana Pop (waits on people)',
      '  Waited for by returns',
      'shipping   Needs info',
      '  Acts next: Question assignee Ana Pop (waits on people)',
      'returns    Spec in progress [Blocked]',
      '  Acts next: Spec approver Ana Pop (waits on people)',
      '  Waits for payments at spec-approved (Spec awaiting approval)',
      'loyalty    Spec awaiting approval',
      '  Acts next: Spec approver Ana Pop (waits on people)',
      'search     Ready (0 of 2 Tickets done)',
      '  Acts next: agent (waits on agents)',
      '  search.T1  ready-for-agent  Search products by name',
      '  search.T2  ready-for-human  Filter products by price',
      'basket     In build (1 of 3 Tickets done)',
      '  Acts next: agent (waits on agents)',
      '  basket.T1  done             Add a product to the basket',
      '  basket.T2  in build         Change the quantity of a product',
      '  basket.T3  ready-for-agent  Empty the basket',
      'checkout   In review (1 of 2 Tickets done)',
      '  Acts next: reviewer Ion Radu (waits on people)',
      '  checkout.T1  done       Choose a delivery address',
      '  checkout.T2  in review  Confirm the order',
      'reviews    Shipped (2 of 2 Tickets done)',
      '  Acts next: nobody',
      '  reviews.T1  done     Write a review',
      '  reviews.T2  done     Show the reviews of a product',
      '  reviews.T3  wontfix  Import reviews from the old shop',
      '',
      'Dropped, left out of every count:',
      'vouchers   Dropped',
      '  Acts next: nobody',
    ]);
  });
});

describe('agent-factory with a command it does not know', () => {
  it.each([
    { typed: 'no command', args: [], firstLine: 'Name a command.' },
    { typed: 'an unknown command', args: ['stats'], firstLine: '"stats" is not a command.' },
  ])('says how to run it and exits with 2 for $typed', ({ args, firstLine }) => {
    const { exitCode, printed, errors } = agentFactory(...args);

    expect(exitCode).toBe(2);
    expect(printed).toEqual([]);
    expect(errors).toEqual([
      firstLine,
      'Usage: agent-factory status [feature] [--json] [--sample]',
      '       agent-factory check [--json] [--sample] [--range=<from>..<to>]',
      '  status            Print every Feature with its Feature status.',
      '  status <feature>  Print one Feature with who approved its Spec and its breakdown, and when, and its User stories with their Tickets and its Questions.',
      '  check             List every problem of the project, errors first. Exit 1 when there is an error.',
      '  --range=<from>..<to>  With check: judge the commits after <from> up to <to> only, merged or not, and leave <to> out for the newest commit.',
      '  --json            Print JSON, with the content of the project snapshot, instead of text.',
      '  --sample          Run on the sample project, invented data that ships with agent-factory.',
    ]);
  });
});
