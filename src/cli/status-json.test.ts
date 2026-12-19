import { describe, expect, it } from 'vitest';
import { run } from './run.js';

/** Runs `agent-factory <args>` on the sample project and keeps what it prints. */
function agentFactory(...args: string[]) {
  const printed: string[] = [];
  const errors: string[] = [];
  const exitCode = run(
    [...args, '--sample'],
    { print: (line) => printed.push(line), printError: (line) => errors.push(line) },
    { now: new Date('2026-12-18T09:30:00Z') },
  );
  return { exitCode, printed, errors };
}

describe('agent-factory status --json', () => {
  it('prints the project snapshot as one JSON document and nothing else, and exits with 0', () => {
    const { exitCode, printed, errors } = agentFactory('status', '--json');

    expect(exitCode).toBe(0);
    expect(errors).toEqual([]);
    expect(printed).toHaveLength(1);
    const snapshot = JSON.parse(printed[0] ?? '');
    expect(snapshot.features.map((feature: { name: string }) => feature.name)).toEqual([
      'customers',
      'catalogue',
      'payments',
      'shipping',
      'returns',
      'loyalty',
      'search',
      'basket',
      'checkout',
      'reviews',
    ]);
    expect(snapshot.droppedFeatures.map((feature: { name: string }) => feature.name)).toEqual([
      'vouchers',
    ]);
    expect(snapshot.builtAt).toBe('2026-12-18T09:30:00.000Z');
    expect(snapshot.waitingOn).toEqual({ people: 7, agents: 2, nothing: 1 });
  });
});

describe('agent-factory status <feature> --json', () => {
  it('prints the Feature as the snapshot holds it, with its User stories, Tickets and Questions', () => {
    const { exitCode, printed } = agentFactory('status', 'shipping', '--json');

    expect(exitCode).toBe(0);
    expect(printed).toHaveLength(1);
    const feature = JSON.parse(printed[0] ?? '');
    expect(feature).toMatchObject({
      name: 'shipping',
      status: 'needs-info',
      actsNext: { waitingOn: 'people' },
      tickets: [],
      questions: [{ id: 'shipping.Q1', open: true, assignee: 'Ana Pop' }],
    });
    expect(feature.userStories).toHaveLength(1);
  });

  it('names the Features and exits with 2 for a name that no Feature has, even when JSON is asked for', () => {
    const { exitCode, printed, errors } = agentFactory('status', 'refunds', '--json');

    expect(exitCode).toBe(2);
    expect(printed).toEqual([]);
    expect(errors[0]).toMatch(/^"refunds" is not a Feature of the project\. Its Features are: /);
  });
});

describe('agent-factory status <feature>', () => {
  it('lists the Questions of the Feature, with whether each is open and whom it is assigned to', () => {
    const { printed } = agentFactory('status', 'shipping');

    expect(printed.slice(-2)).toEqual([
      '  Questions:',
      '    shipping.Q1  open, assigned to Ana Pop',
    ]);
  });
});

describe('agent-factory with an option it does not know', () => {
  it('says so, shows how to run it and exits with 2', () => {
    const { exitCode, printed, errors } = agentFactory('status', '--yaml');

    expect(exitCode).toBe(2);
    expect(printed).toEqual([]);
    expect(errors[0]).toBe('"--yaml" is not an option.');
  });
});
