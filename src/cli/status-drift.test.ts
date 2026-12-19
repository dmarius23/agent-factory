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

/** What `agent-factory status <args>` prints for the given builder. */
function printedBy(builder: ReturnType<typeof inventProject>, ...args: string[]): string[] {
  const printed: string[] = [];
  run(
    ['status', '--sample', ...args],
    { print: (line) => printed.push(line), printError: () => undefined },
    { sample: builder.build(), now },
  );
  return printed;
}

const shop = () =>
  inventProject().feature('payments', { spec: 'approved', area: 'src/payments/**', tickets: [{}] });

describe('agent-factory status, the count of drifted Features and a project without drift', () => {
  it('counts the Features that carry a Drift mark', () => {
    const printed = printedBy(
      shop()
        .feature('returns', { spec: 'approved', area: 'src/returns/**', tickets: [{}] })
        .commit({ message: 'Fix rounding', paths: ['src/payments/pay.ts'] }),
    );

    expect(printed.at(-1)).toBe('Drift: 1 of 2 Features carry a Drift mark.');
  });

  it('says nothing about the count while no Feature drifted', () => {
    expect(printedBy(shop()).join('\n')).not.toContain('Drift:');
  });

  it('says that drift is not set up, and shows no mark', () => {
    const printed = printedBy(
      shop()
        .driftNotSetUp()
        .commit({ message: 'Fix rounding', paths: ['src/payments/pay.ts'] }),
    );

    expect(printed.slice(-2)).toEqual([
      '',
      'Drift is not set up: the project has no docs/agents/drift.md. Run /setup-agent-factory to write it.',
    ]);
    expect(printed.join('\n')).not.toContain('[Drift]');
  });

  it('shows no mark for an approved Spec without an Area while drift is not set up', () => {
    const printed: string[] = [];
    run(
      ['status', '--sample'],
      { print: (line) => printed.push(line), printError: () => undefined },
      {
        sample: inventProject()
          .driftNotSetUp()
          .feature('payments', { spec: 'approved', area: null, tickets: [{}] })
          .build(),
        now,
      },
    );

    expect(printed.join('\n')).not.toContain('[Drift]');
    expect(printed.join('\n')).not.toContain('Drift:');
  });

  it('carries the setup state and the count in the JSON of the project', () => {
    const json = JSON.parse(
      printedBy(
        shop().commit({ message: 'Fix rounding', paths: ['src/payments/pay.ts'] }),
        '--json',
      ).join('\n'),
    );

    expect(json.driftedFeatures).toBe(1);
    expect(json.driftSetUp).toBe(true);
    expect(json.features[0].drift).toBe(true);
    expect(json.features[0].findings[0].content.commit).toBe('2f00d00');
  });

  it('says that drift is not set up in the JSON', () => {
    const json = JSON.parse(printedBy(shop().driftNotSetUp(), '--json').join('\n'));

    expect(json.driftSetUp).toBe(false);
  });
});
