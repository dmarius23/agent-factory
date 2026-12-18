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
  const exitCode = run(args, {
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
      '  customers.T1  ready-for-agent  Register a customer',
      '  customers.T2  needs-triage     Let a customer sign in',
      'catalogue  Breakdown awaiting approval (no Tickets yet)',
      'payments   Spec awaiting approval',
      'shipping   Needs info',
      'returns    Spec in progress',
      'loyalty    Spec awaiting approval',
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
      'Usage: agent-factory status [feature]',
      '  status            Print every Feature with its Feature status.',
      '  status <feature>  Print one Feature with who approved its Spec and its breakdown, and when, and its User stories with their Tickets.',
    ]);
  });
});
